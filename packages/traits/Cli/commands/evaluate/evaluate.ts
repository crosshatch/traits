import { Effect, Layer, Match, Predicate, Result, Runtime, Schema as S } from "effect"
import { CliError, Command, Flag } from "effect/cli"

import * as Agent from "../../../Agent/index.ts"
import { AllowanceStore } from "../../../Allowance/index.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Report from "../../../Report/index.ts"
import { Money } from "../../../schema/index.ts"
import { TelemetryConstants } from "../../../Telemetry/index.ts"
import * as Format from "../../../util/Format.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"
import * as Display from "../../Display.ts"
import { dotenv, optional, unpriced, Verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import * as Project from "../../Project.ts"
import * as After from "./After.ts"
import { fixInconclusives } from "./fixInconclusives.ts"
import { IncompleteEvaluationError, IncompleteEvaluationErrorReason } from "./IncompleteEvaluationError.ts"
import { printReport } from "./printReport.ts"
import { printSpend } from "./printSpend.ts"
import { printSummary } from "./printSummary.ts"

/** The report has already been printed. This carries the exit code for a run that found violations. */
export class ViolationsFoundError extends S.TaggedError<ViolationsFoundError>()("ViolationsFoundError", {}) {
  override readonly [CliError.userMessage] = "Some assertions are violated."
  override readonly [Runtime.errorExitCode] = 1
}

export class LoopRequiresFixError extends S.TaggedError<LoopRequiresFixError>()("LoopRequiresFixError", {}) {
  override readonly [CliError.userMessage] = "--loop requires --fix-violations or --fix-inconclusives."
  override readonly [Runtime.errorExitCode] = 3
}

const sameEvaluation = S.toEquivalence(Evaluation.Evaluation)

const flags = {
  after: Flag.Literals("after", ["confirm"]).pipe(
    Flag.withDescription("Review violations for false positives with read access. Cannot be combined with fix flags."),
    optional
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
  fixInconclusives: Flag.Boolean("fix-inconclusives").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Clarify ambiguous trait wording and re-evaluate, after any violation fixes.")
  ),
  fixViolations: Flag.Boolean("fix-violations").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Fix source violations, dismiss false positives and verify the edits.")
  ),
  loop: Flag.String("loop").pipe(
    Flag.withOptionalValue("unlimited"),
    Flag.withSchema(S.Union([S.Literal("unlimited"), S.NumberFromString.check(S.isInt(), S.isGreaterThan(0))])),
    Flag.map((limit) => (limit === "unlimited" ? Infinity : limit)),
    Flag.withMetavar("passes"),
    Flag.withDescription(
      "Repeat the selected fixes without a pass limit. Use --loop=N for up to N total passes. Requires --fix-violations or --fix-inconclusives."
    ),
    optional
  )
}

type Args = Command.Command.Config.Infer<typeof flags>

const run = Effect.fnUntraced(
  function* (args: Args) {
    let before: Evaluation.Evaluation
    let report: Report.Report
    do {
      before = yield* Evaluation.evaluateFromFs.pipe(Progress.checks)
      const initial = yield* Report.make(before).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      const { violations } = Report.counts(initial)
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsViolationsBefore, violations)
      if (initial === undefined) return yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsViolationsAfter, 0)
      report = initial
    } while (Report.hasUnfundedChecks(report) && (yield* AllowanceSetup.raise))

    const fixSource = args.fixViolations && Report.hasViolations(report)
    const refine = args.fixInconclusives && Report.hasInconclusive(report)
    const mode = args.fixViolations ? "fix" : args.after
    const verbose = yield* Verbose
    const summary = verbose ? "violations" : "all"
    if (verbose || (!fixSource && !refine)) {
      yield* printReport(report)
      yield* printSummary(report, summary)
    }
    const fixing = fixSource || refine
    const runPass = Effect.fnUntraced(function* (before: Evaluation.Evaluation, report: Report.Report) {
      const result =
        mode === undefined
          ? { evaluation: before, report }
          : yield* After.run({ mode, before, report, fixInconclusives: args.fixInconclusives })
      let verified = result.evaluation
      let remaining: Report.Report | undefined = result.report
      let added = 0
      if (args.fixInconclusives && remaining !== undefined && Report.hasInconclusive(remaining)) {
        const previous: Report.Report = remaining
        const refinement = yield* Effect.result(fixInconclusives(previous))
        if (Result.isFailure(refinement)) {
          if (!verbose) {
            yield* printReport(previous)
            yield* printSummary(previous, "inconclusive")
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
      const { violations } = Report.counts(remaining)
      if (fixing) yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsViolationsAfter, violations)
      return { verified, remaining, added, violations }
    })
    for (let pass = 1; ; pass++) {
      const step = runPass(before, report)
      const { verified, remaining, added, violations } = yield* fixing
        ? step.pipe(
            Effect.withSpan("Cli.Evaluate.FixPass", {
              attributes: {
                [TelemetryConstants.TraitsFixPass]: pass,
                [TelemetryConstants.TraitsViolationsBefore]: Report.counts(report).violations
              }
            })
          )
        : step
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsViolationsAfter, violations)
      if (remaining === undefined) return
      const actionable =
        (args.fixViolations && Report.hasViolations(remaining)) ||
        (args.fixInconclusives && Report.hasInconclusive(remaining))
      if (args.loop !== undefined && actionable && !Report.hasIncomplete(remaining)) {
        if (pass >= args.loop) {
          yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsStopReason, "pass_limit")
          yield* Display.diagnostic(`Fix pass limit reached (${pass}).`, true)
        } else if (sameEvaluation(before, verified)) {
          yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsStopReason, "unchanged")
          yield* Display.diagnostic("Stopping because the evaluation is unchanged.", true)
        } else {
          yield* AllowanceStore.AllowanceStore.use((allowance) => allowance.assertAvailable)
          const limit = args.loop === Infinity ? "" : ` of ${args.loop}`
          yield* Display.diagnostic(`Fix pass ${pass + 1}${limit}…`, true)
          before = verified
          report = remaining
          continue
        }
      }
      if (added > 0) {
        yield* Display.diagnostic(
          `Refinement revealed ${Format.pluralize(added, "new violation")}. Run traits evaluate --fix-violations to address ${added === 1 ? "it" : "them"}.`,
          true
        )
      }
      if (Report.hasIncomplete(remaining))
        return yield* new IncompleteEvaluationError({
          reason: IncompleteEvaluationErrorReason.IncompleteChecks({ count: remaining.incomplete.length })
        })
      if (Report.hasViolations(remaining)) return yield* ViolationsFoundError.make({})
      return
    }
  },
  Effect.onExit(() => printSpend)
)

export const evaluate = Command.make("evaluate", flags).pipe(
  Command.withShortDescription("Check files against traits and report violations."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. With --fix-inconclusives, validated refinements and their reasons are recorded in traits.journal when the journal is on. Exits with 1 when an assertion is violated, 2 when something could not be assessed or the agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid or the traits fail the integrity check, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
  ),
  Command.withHandler(
    Effect.fn("Cli.Evaluate")(function* (args) {
      yield* Effect.annotateCurrentSpan({
        [TelemetryConstants.TraitsFixViolations]: args.fixViolations,
        [TelemetryConstants.TraitsFixInconclusives]: args.fixInconclusives,
        [TelemetryConstants.TraitsConfirm]: args.after === "confirm",
        [TelemetryConstants.TraitsLoop]: Match.value(args.loop).pipe(
          Match.when(Predicate.isUndefined, () => "off"),
          Match.when(
            (limit) => limit === Infinity,
            () => "unlimited"
          ),
          Match.orElse((limit) => `${limit}`)
        )
      })
      if (args.after !== undefined && (args.fixViolations || args.fixInconclusives)) {
        return yield* CliError.InvalidValue.make({
          kind: "flag",
          option: "after",
          value: args.after,
          expected: "confirm without fix flags"
        })
      }
      if (args.loop !== undefined && !args.fixViolations && !args.fixInconclusives) {
        return yield* LoopRequiresFixError.make({})
      }
      return yield* Display.setupWarnings.pipe(
        Effect.andThen(AllowanceSetup.ensure(args.allowance, args.unpriced)),
        Effect.andThen(run(args)),
        Effect.provide(
          Agent.layer.pipe(
            Layer.provideMerge(Project.services),
            Layer.provideMerge(Preflight.layer),
            Layer.provideMerge(Project.environment(args.dotenv))
          )
        ),
        Effect.provideService(Preflight.Needs, [
          ...(args.after === undefined ? [] : [{ label: "Reviewing violations", permission: "read" } as const]),
          ...(args.fixInconclusives ? [{ label: "Refining traits", permission: "read" } as const] : []),
          ...(args.fixViolations ? [{ label: "Fixing violations", permission: "edit" } as const] : [])
        ])
      )
    })
  ),
  Command.withGlobalFlags([Verbose])
)
