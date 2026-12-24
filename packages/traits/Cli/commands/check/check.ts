import { Effect, Layer, Match, Predicate, Result, Runtime, Schema as S } from "effect"
import { CliError, Command, Flag } from "effect/cli"

import * as Agent from "../../../Agent/index.ts"
import { AllowanceStore } from "../../../Allowance/index.ts"
import * as Check from "../../../Check/index.ts"
import { CommandsUtil, EnvFile } from "../../../Local/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Report from "../../../Report/index.ts"
import { Money } from "../../../schema/index.ts"
import { TelemetryConstants } from "../../../Telemetry/index.ts"
import * as Format from "../../../util/Format.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"
import * as Display from "../../Display.ts"
import { dotenv, optional, unpriced, Verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import * as After from "./After.ts"
import { fixUncertain } from "./fixUncertain.ts"
import { IncompleteCheckError, IncompleteCheckErrorReason } from "./IncompleteCheckError.ts"
import { printReport } from "./printReport.ts"
import { printSpend } from "./printSpend.ts"
import { printSummary } from "./printSummary.ts"

/** The report has already been printed. This carries the exit code for a run that found deviations. */
export class DeviationsFoundError extends S.TaggedError<DeviationsFoundError>()("DeviationsFoundError", {}) {
  override readonly [CliError.userMessage] = "Deviations were found."
  override readonly [Runtime.errorExitCode] = 1
}

export class ReviewWithFixError extends S.TaggedError<ReviewWithFixError>()("ReviewWithFixError", {}) {
  override readonly [CliError.userMessage] = "--review cannot be combined with --fix-deviations or --fix-uncertain."
  override readonly [Runtime.errorExitCode] = 3
}

export class LoopRequiresFixError extends S.TaggedError<LoopRequiresFixError>()("LoopRequiresFixError", {}) {
  override readonly [CliError.userMessage] = "--loop requires --fix-deviations or --fix-uncertain."
  override readonly [Runtime.errorExitCode] = 3
}

const sameResult = S.toEquivalence(Check.CheckResult)

const flags = {
  review: Flag.Boolean("review").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Review deviations for false positives with read access. Cannot be combined with fix flags.")
  ),
  allowance: Flag.String("allowance").pipe(
    Flag.withSchema(Money.UsdLimitFromString),
    Flag.withMetavar("usd"),
    Flag.withDescription(
      "Save a weekly USD limit shared across worktrees, such as 2.50. Use 0 to block spending or -1 for no limit. Provider-reported costs from the last seven days count. In-flight requests may exceed the limit. Required on the first run unless the terminal can prompt."
    ),
    optional
  ),
  unpriced,
  dotenv,
  fixUncertain: Flag.Boolean("fix-uncertain").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Clarify ambiguous trait wording and recheck, after any deviation fixes.")
  ),
  fixDeviations: Flag.Boolean("fix-deviations").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Fix source deviations, dismiss false positives and verify the edits.")
  ),
  loop: Flag.String("loop").pipe(
    Flag.withOptionalValue("unlimited"),
    Flag.withSchema(S.Union([S.Literal("unlimited"), S.NumberFromString.check(S.isInt(), S.isGreaterThan(0))])),
    Flag.map((limit) => (limit === "unlimited" ? Infinity : limit)),
    Flag.withMetavar("passes"),
    Flag.withDescription(
      "Repeat the selected fixes without a pass limit. Use --loop=N for up to N total passes. Requires --fix-deviations or --fix-uncertain."
    ),
    optional
  )
}

type Args = Command.Command.Config.Infer<typeof flags>

const run = Effect.fnUntraced(
  function* (args: Args) {
    let before: Check.CheckResult
    let report: Report.Report
    do {
      before = yield* Check.check.pipe(Progress.checks)
      const initial = yield* Report.make(before).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      const { deviations } = Report.counts(initial)
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsDeviationsBefore, deviations)
      if (initial === undefined) return yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsDeviationsAfter, 0)
      report = initial
    } while (Report.hasUnfundedChecks(report) && (yield* AllowanceSetup.raise))

    const fixSource = args.fixDeviations && Report.hasDeviations(report)
    const refine = args.fixUncertain && Report.hasUncertain(report)
    const mode = Match.value(args).pipe(
      Match.when({ fixDeviations: true }, () => "fix" as const),
      Match.when({ review: true }, () => "review" as const),
      Match.orElse(() => undefined)
    )
    const verbose = yield* Verbose
    const summary = verbose ? "deviations" : "all"
    if (verbose || (!fixSource && !refine)) {
      yield* printReport(report)
      yield* printSummary(report, summary)
    }
    const fixing = fixSource || refine
    const runPass = Effect.fnUntraced(function* (before: Check.CheckResult, report: Report.Report) {
      const result =
        mode === undefined
          ? { checkResult: before, report }
          : yield* After.run({ mode, before, report, fixUncertain: args.fixUncertain })
      let verified = result.checkResult
      let remaining: Report.Report | undefined = result.report
      let added = 0
      if (args.fixUncertain && remaining !== undefined && Report.hasUncertain(remaining)) {
        const previous: Report.Report = remaining
        const refinement = yield* Effect.result(fixUncertain(previous))
        if (Result.isFailure(refinement)) {
          if (!verbose) {
            yield* printReport(previous)
            yield* printSummary(previous, "uncertain")
          }
          return yield* refinement.failure
        }
        const revised = refinement.success
        if (revised !== undefined) {
          verified = revised
          remaining = yield* Report.make(revised).pipe(Effect.provide(Report.FindingIdGenerator.layer))
        }
        yield* printReport(remaining)
        yield* printSummary(remaining, summary)
        if (!Report.needsAttention(remaining)) {
          const display = yield* Display.stdout
          yield* Display.log(Display.style({ display, color: "green", text: "No findings remain." }), true)
        } else {
          added = Report.Comparison.make({ before: previous, after: remaining }).new
        }
      }
      const { deviations } = Report.counts(remaining)
      if (fixing) yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsDeviationsAfter, deviations)
      return { verified, remaining, added, deviations }
    })
    for (let pass = 1; ; pass++) {
      const step = runPass(before, report)
      const { verified, remaining, added, deviations } = yield* fixing
        ? step.pipe(
            Effect.withSpan("Cli.Check.FixPass", {
              attributes: {
                [TelemetryConstants.TraitsFixPass]: pass,
                [TelemetryConstants.TraitsDeviationsBefore]: Report.counts(report).deviations
              }
            })
          )
        : step
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsDeviationsAfter, deviations)
      if (remaining === undefined) return
      const actionable =
        (args.fixDeviations && Report.hasDeviations(remaining)) || (args.fixUncertain && Report.hasUncertain(remaining))
      if (args.loop !== undefined && actionable && !Report.hasIncomplete(remaining)) {
        if (pass >= args.loop) {
          yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsStopReason, "pass_limit")
          yield* Display.diagnostic(`Fix pass limit reached (${pass}).`, true)
        } else if (sameResult(before, verified)) {
          yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsStopReason, "unchanged")
          yield* Display.diagnostic("Stopping because the check result is unchanged.", true)
        } else {
          yield* Effect.flatten(AllowanceStore.AssertAvailable)
          const limit = args.loop === Infinity ? "" : ` of ${args.loop}`
          yield* Display.diagnostic(`Fix pass ${pass + 1}${limit}…`, true)
          before = verified
          report = remaining
          continue
        }
      }
      if (added > 0) {
        yield* Display.diagnostic(
          `Refinement revealed ${Format.pluralize(added, "new deviation")}. Run traits check --fix-deviations to address ${added === 1 ? "it" : "them"}.`,
          true
        )
      }
      if (Report.hasIncomplete(remaining))
        return yield* new IncompleteCheckError({
          reason: IncompleteCheckErrorReason.IncompleteChecks({ count: remaining.incomplete.length })
        })
      if (Report.hasDeviations(remaining)) return yield* DeviationsFoundError.make({})
      return
    }
  },
  Effect.onExit(() => printSpend)
)

export const check = Command.make("check", flags).pipe(
  Command.withShortDescription("Check files against traits and report deviations."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. With --fix-uncertain, validated refinements and their reasons are recorded in traits.journal when the journal is on. Exits with 1 when a deviation is found, 2 when something could not be assessed or the agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid or the traits fail the integrity check, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
  ),
  Command.withHandler(
    Effect.fn("Cli.Check")(function* (args) {
      yield* Effect.annotateCurrentSpan({
        [TelemetryConstants.TraitsFixDeviations]: args.fixDeviations,
        [TelemetryConstants.TraitsFixUncertain]: args.fixUncertain,
        [TelemetryConstants.TraitsReview]: args.review,
        [TelemetryConstants.TraitsLoop]: Match.value(args.loop).pipe(
          Match.when(Predicate.isUndefined, () => "off"),
          Match.when(
            (limit) => limit === Infinity,
            () => "unlimited"
          ),
          Match.orElse((limit) => `${limit}`)
        )
      })
      if (args.review && (args.fixDeviations || args.fixUncertain)) {
        return yield* ReviewWithFixError.make({})
      }
      if (args.loop !== undefined && !args.fixDeviations && !args.fixUncertain) {
        return yield* LoopRequiresFixError.make({})
      }
      return yield* Display.setupWarnings.pipe(
        Effect.andThen(AllowanceSetup.ensure(args.allowance, args.unpriced)),
        Effect.andThen(run(args)),
        Effect.provide(
          CommandsUtil.layer.pipe(
            Layer.provideMerge(Agent.layer),
            Layer.provideMerge(Preflight.layer),
            Layer.provideMerge(EnvFile.layer(args.dotenv))
          )
        ),
        Effect.provideService(Preflight.Needs, [
          ...(args.review ? [{ label: "Reviewing deviations", permission: "read" } as const] : []),
          ...(args.fixUncertain ? [{ label: "Refining traits", permission: "read" } as const] : []),
          ...(args.fixDeviations ? [{ label: "Fixing deviations", permission: "edit" } as const] : [])
        ])
      )
    })
  ),
  Command.withGlobalFlags([Verbose])
)
