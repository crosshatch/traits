import { Array, Effect, Layer, Match, pipe, Predicate, Result, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { AllowanceStore } from "../../../Allowance/index.ts"
import * as Check from "../../../Check/index.ts"
import * as Inheritance from "../../../Inheritance/index.ts"
import { ProjectStore, EnvFile } from "../../../Local/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Report from "../../../Report/index.ts"
import { GlobPatterns } from "../../../schema/index.ts"
import { TelemetryConstants } from "../../../Telemetry/index.ts"
import * as Format from "../../../util/Format.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import * as WorkspaceRelative from "../../WorkspaceRelative.ts"
import * as After from "./After.ts"
import type { Args } from "./check.ts"
import { fixUncertain } from "./fixUncertain.ts"
import { IncompleteCheckError, IncompleteCheckErrorReason } from "./IncompleteCheckError.ts"
import { printReport } from "./printReport.ts"
import { printSpend } from "./printSpend.ts"
import { printSummary } from "./printSummary.ts"

/** The report has already been printed. This carries the exit code for a run that found suspicions. */
export class SuspicionsFoundError extends S.TaggedError<SuspicionsFoundError, { readonly brand: unique symbol }>()(
  "SuspicionsFoundError",
  {}
) {
  override readonly [CliError.userMessage] = "Suspicions were found."
  override readonly [Runtime.errorExitCode] = 1
}

/** The report has already been printed. This carries the exit code for a run that left contradicting traits unchecked. */
export class ContradictionsFoundError extends S.TaggedError<
  ContradictionsFoundError,
  { readonly brand: unique symbol }
>()("ContradictionsFoundError", {}) {
  override readonly [CliError.userMessage] =
    "Traits contradict each other and were not checked. Run traits tensions to see them."
  override readonly [Runtime.errorExitCode] = 1
}

export class ReviewWithFixError extends S.TaggedError<ReviewWithFixError, { readonly brand: unique symbol }>()(
  "ReviewWithFixError",
  {}
) {
  override readonly [CliError.userMessage] = "--review cannot be combined with --fix-violations or --fix-uncertain."
  override readonly [Runtime.errorExitCode] = 3
}

export class LoopRequiresFixError extends S.TaggedError<LoopRequiresFixError, { readonly brand: unique symbol }>()(
  "LoopRequiresFixError",
  {}
) {
  override readonly [CliError.userMessage] = "--loop requires --fix-violations or --fix-uncertain."
  override readonly [Runtime.errorExitCode] = 3
}

/** The patterns as a check takes them, relative to the workspace root, from the ones a terminal gives relative to the current directory. */
const selection = Effect.fnUntraced(function* (patterns: ReadonlyArray<string>) {
  if (!Array.isReadonlyArrayNonEmpty(patterns)) {
    return undefined
  }
  const relative = yield* Effect.forEach(patterns, WorkspaceRelative.fromCurrentDirectory, { concurrency: 1 })
  return yield* pipe(
    Array.map(relative, (pattern) => (pattern === "" ? "**" : pattern)),
    S.decodeEffect(S.Array(GlobPatterns.GlobPattern))
  )
})

/** Traits from outside the project that await review or cannot be read are left out of the check, which a frozen check refuses to do. Nothing is changed either way. */
const reviewed = Effect.fnUntraced(function* (frozen: boolean) {
  const status = yield* Inheritance.survey()
  if (Inheritance.isSettled(status)) {
    return
  }
  const { unreadable, removed } = status
  const pending = Array.map(status.pending, (candidate) => candidate.path)
  if (frozen) {
    return yield* Inheritance.UnreviewedTraitsError.make({ pending, unreadable, removed })
  }
  const unchecked = Inheritance.unreviewed({ pending, unreadable, removed: [] })
  if (Array.isArrayNonEmpty(unchecked)) {
    yield* Display.warning(`${Array.join(unchecked, " ")} Until then they are not checked against.`)
  }
  yield* Effect.forEach(
    Inheritance.unreviewed({ pending: [], unreadable: [], removed }),
    (line) => Display.warning(line),
    {
      concurrency: 1,
      discard: true
    }
  )
})

const run = Effect.fnUntraced(
  function* (args: Args) {
    let before: Check.CheckResult
    let report: Report.Report
    do {
      before = yield* Check.check.pipe(Progress.checks)
      const skipped = Check.oversizedNotice(before)
      if (skipped !== undefined) {
        yield* Display.warning(skipped, true)
      }
      const initial = yield* Report.make(before).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      const { suspicions } = Report.counts(initial)
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsBefore, suspicions)
      if (initial === undefined) {
        return yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsAfter, 0)
      }
      report = initial
    } while (Report.hasUnfundedChecks(report) && (yield* AllowanceSetup.raise))

    const fixSource = args.fixViolations && Report.hasSuspicions(report)
    const refine = args.fixUncertain && Report.hasUncertain(report)
    const mode = Match.value(args).pipe(
      Match.when({ fixViolations: true }, () => "fix" as const),
      Match.when({ review: true }, () => "review" as const),
      Match.orElse(() => undefined)
    )
    const verbose = yield* Verbose
    const summary = verbose ? "suspicions" : "all"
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
      const { suspicions } = Report.counts(remaining)
      if (fixing) {
        yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsAfter, suspicions)
      }
      return { verified, remaining, added, suspicions }
    })
    for (let pass = 1; ; pass++) {
      const step = runPass(before, report)
      const { verified, remaining, added, suspicions } = yield* fixing
        ? step.pipe(
            Effect.withSpan("Cli.Check.FixPass", {
              attributes: {
                [TelemetryConstants.TraitsFixPass]: pass,
                [TelemetryConstants.TraitsSuspicionsBefore]: Report.counts(report).suspicions
              }
            })
          )
        : step
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsAfter, suspicions)
      if (remaining === undefined) {
        return
      }
      const actionable =
        (args.fixViolations && Report.hasSuspicions(remaining)) || (args.fixUncertain && Report.hasUncertain(remaining))
      if (args.loop !== undefined && actionable && !Report.hasIncomplete(remaining)) {
        if (pass >= args.loop) {
          yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsStopReason, "pass_limit")
          yield* Display.diagnostic(`Fix pass limit reached (${pass}).`, true)
        } else if (S.toEquivalence(Check.CheckResult)(before, verified)) {
          yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsStopReason, "unchanged")
          yield* Display.diagnostic("Stopping because the check result is unchanged.", true)
        } else {
          yield* AllowanceStore.assertAvailable
          const limit = args.loop === Infinity ? "" : ` of ${args.loop}`
          yield* Display.diagnostic(`Fix pass ${pass + 1}${limit}…`, true)
          before = verified
          report = remaining
          continue
        }
      }
      if (added > 0) {
        yield* Display.diagnostic(
          `Refinement revealed ${Format.pluralize(added, "new suspicion")}. Run traits check --fix-violations to settle ${added === 1 ? "it" : "them"}.`,
          true
        )
      }
      if (remaining.incompleteComparisons !== undefined) {
        return yield* IncompleteCheckError.make({
          reason: IncompleteCheckErrorReason.cases.IncompleteComparisons.make({
            count: remaining.incompleteComparisons.unanswered
          })
        })
      }
      if (Report.hasIncomplete(remaining)) {
        return yield* IncompleteCheckError.make({
          reason: IncompleteCheckErrorReason.cases.IncompleteChecks.make({ count: remaining.incomplete.length })
        })
      }
      if (Report.hasSuspicions(remaining)) {
        return yield* SuspicionsFoundError.make({})
      }
      if (remaining.contradictions !== undefined) {
        return yield* ContradictionsFoundError.make({})
      }
      return
    }
  },
  Effect.onExit(() => printSpend)
)

export default Effect.fn("Cli.Check")(function* (args: Args) {
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.TraitsFixViolations]: args.fixViolations,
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
  if (args.review && (args.fixViolations || args.fixUncertain)) {
    return yield* ReviewWithFixError.make({})
  }
  if (args.loop !== undefined && !args.fixViolations && !args.fixUncertain) {
    return yield* LoopRequiresFixError.make({})
  }
  return yield* Display.setupWarnings.pipe(
    Effect.andThen(reviewed(args.frozen)),
    Effect.andThen(AllowanceSetup.ensure(args.allowance)),
    Effect.andThen(run(args)),
    Effect.provideServiceEffect(
      Check.CheckSelection,
      Effect.all({ files: selection(args.paths), traits: selection(args.trait) }, { concurrency: "unbounded" })
    ),
    Effect.provide(
      ProjectStore.layer.pipe(Layer.provideMerge(Preflight.layerAgent), Layer.provideMerge(EnvFile.layer(args.dotenv)))
    ),
    Effect.provideService(Preflight.Needs, [
      ...(args.review ? [{ label: "Reviewing suspicions", permission: "read" } as const] : []),
      ...(args.fixUncertain ? [{ label: "Refining traits", permission: "read" } as const] : []),
      ...(args.fixViolations ? [{ label: "Fixing violations", permission: "edit" } as const] : [])
    ])
  )
})
