import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import * as Acquisition from "../../../Acquisition/index.ts"
import * as Check from "../../../Check/index.ts"
import { ProjectStore, EnvFile, prepareSnapshot } from "../../../Local/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Report from "../../../Report/index.ts"
import { GlobPatterns } from "../../../schema/index.ts"
import { TelemetryConstants } from "../../../Telemetry/index.ts"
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
    const before = yield* Check.check.pipe(Progress.checks)
    const skipped = Check.oversizedNotice(before)
    if (skipped !== undefined) {
      yield* Display.warning(skipped, true)
    }
    const report = yield* Report.make(before).pipe(Effect.provide(Report.FindingIdGenerator.layer))
    const { suspicions } = Report.counts(report)
    yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsBefore, suspicions)
    if (report === undefined) {
      yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsAfter, 0)
      return
    }

    yield* printReport(report)
    yield* printSummary(report, (yield* Verbose) ? "suspicions" : "all")
    const remaining = args.review ? (yield* After.run({ before, report })).report : report
    yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsSuspicionsAfter, Report.counts(remaining).suspicions)
    return remaining
  },
  Effect.onExit(() => printSpend)
)

const exitForReport = Effect.fnUntraced(function* (remaining: Report.Report | undefined) {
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
})

export default Effect.fn("Cli.Check")(function* (args: Args) {
  yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsReview, args.review)
  return yield* Effect.gen(function* () {
    yield* Display.setupWarnings
    yield* reviewed(args.frozen)
    const saveSnapshot = args.snapshot === undefined ? () => Effect.void : yield* prepareSnapshot(args.snapshot)
    // A failed review can still leave reusable decisions.
    const report = yield* run(args).pipe(Effect.onExit(saveSnapshot))
    yield* exitForReport(report)
  }).pipe(
    Effect.scoped,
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
