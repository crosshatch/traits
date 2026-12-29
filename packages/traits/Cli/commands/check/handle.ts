import { Array, Effect, Layer, pipe, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import * as Acquisition from "../../../Acquisition/index.ts"
import * as Check from "../../../Check/index.ts"
import { ProjectStore, EnvFile, withSnapshot } from "../../../Local/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Report from "../../../Report/index.ts"
import { GlobPatterns } from "../../../schema/index.ts"
import { TelemetryConstants } from "../../../Telemetry/index.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import * as WorkspaceRelative from "../../WorkspaceRelative.ts"
import * as After from "./After.ts"
import type { Args } from "./check.ts"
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
  const status = yield* Acquisition.survey()
  if (Acquisition.isSettled(status)) {
    return
  }
  const { unreadable, removed } = status
  const pending = Array.map(status.pending, (candidate) => candidate.path)
  if (frozen) {
    return yield* Acquisition.UnreviewedTraitsError.make({ pending, unreadable, removed })
  }
  const unchecked = Acquisition.unreviewed({ pending, unreadable, removed: [] })
  if (Array.isArrayNonEmpty(unchecked)) {
    yield* Display.warning(`${Array.join(unchecked, " ")} Until then they are not checked against.`)
  }
  yield* Effect.forEach(
    Acquisition.unreviewed({ pending: [], unreadable: [], removed }),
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

    yield* printReport(report)
    yield* printSummary(report, (yield* Verbose) ? "suspicions" : "all")
    const remaining = args.review ? (yield* After.run({ before, report })).report : report
    yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsAfter, Report.counts(remaining).suspicions)
    if (remaining === undefined) {
      return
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
  },
  Effect.onExit(() => printSpend)
)

export default Effect.fn("Cli.Check")(function* (args: Args) {
  yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsReview, args.review)
  return yield* Display.setupWarnings.pipe(
    Effect.andThen(reviewed(args.frozen)),
    Effect.andThen(AllowanceSetup.ensure(args.allowance)),
    Effect.andThen(args.snapshot === undefined ? run(args) : withSnapshot(run(args), args.snapshot)),
    Effect.provideServiceEffect(
      Check.CheckSelection,
      Effect.all({ files: selection(args.paths), traits: selection(args.trait) }, { concurrency: "unbounded" })
    ),
    Effect.provide(
      ProjectStore.layer.pipe(Layer.provideMerge(Preflight.layerAgent), Layer.provideMerge(EnvFile.layer(args.dotenv)))
    ),
    Effect.provideService(Preflight.Needs, args.review ? ["Reviewing suspicions"] : [])
  )
})
