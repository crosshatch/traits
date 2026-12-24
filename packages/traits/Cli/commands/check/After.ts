import { Array, Effect, Result } from "effect"

import { Agent } from "../../../Agent/index.ts"
import * as Check from "../../../Check/index.ts"
import * as Report from "../../../Report/index.ts"
import * as Review from "../../../Review/index.ts"
import { TelemetryConstants } from "../../../Telemetry/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import { IncompleteCheckError, IncompleteCheckErrorReason } from "./IncompleteCheckError.ts"
import { printReport } from "./printReport.ts"
import { printSummary } from "./printSummary.ts"

export const run = Effect.fn("Cli.Check.after")(function* ({
  mode,
  before,
  report,
  fixInconclusives = false
}: {
  readonly mode: "confirm" | "fix"
  readonly before: Check.CheckResult
  readonly report: Report.Report
  readonly fixInconclusives?: boolean
}) {
  const { violations, files } = Report.counts(report)
  const byId = Report.indexFindings({ report, checkResult: before })
  const count = mode === "confirm" ? byId.size : violations
  if (count === 0) return { checkResult: before, report }
  const verbose = yield* Verbose
  const prompt = yield* Review.toPrompt(report, mode)
  const violationCount = Format.pluralize(count, "violation")
  if (mode === "fix") yield* Display.diagnostic(Display.styleStderr("bold", "Source fixes"))
  yield* Display.diagnostic(
    mode === "confirm"
      ? `Checking ${violationCount} for false positives…`
      : `Running fix agent for ${violationCount} across ${Format.pluralize(files, "file")}…`,
    true
  )
  const reply = yield* Agent.use((agent) => agent.run({ permission: mode === "fix" ? "edit" : "read", prompt })).pipe(
    Progress.withAgentProgress,
    Effect.catchTags({
      TimeoutError: (cause) =>
        new IncompleteCheckError({
          reason: IncompleteCheckErrorReason.AgentTimeout({ cause, activity: mode === "fix" ? "Fix" : "Review" })
        })
    })
  )
  yield* Display.endSection
  if (mode === "confirm" && reply.length > 0) yield* Display.diagnostic(reply, true)
  const extraction = yield* Review.dismissalsFromReply(byId, reply).pipe(
    Effect.catchTags({
      AiError: (cause) =>
        new IncompleteCheckError({ reason: IncompleteCheckErrorReason.DismissalExtractionFailed({ cause }) })
    }),
    Effect.result
  )
  // A failed extraction cannot clear a finding. Still verify edits the agent already made.
  if (
    Result.isFailure(extraction) &&
    (mode === "confirm" ||
      extraction.failure._tag === "DecisionModelError" ||
      extraction.failure._tag === "SchemaError")
  ) {
    return yield* extraction.failure
  }
  const proposals = Result.isSuccess(extraction) ? extraction.success : []
  if (mode === "fix") yield* Display.diagnostic("Verifying fixes…", true)
  const current =
    mode === "fix"
      ? yield* Check.check.pipe(
          Progress.checks,
          Effect.tapError(() =>
            Result.isFailure(extraction) ? Display.diagnostic(extraction.failure.message) : Effect.void
          )
        )
      : before
  const accepted = yield* Review.acceptDismissals({ model: before.model, proposals, current })
  const checkResult = Check.withDismissals(
    current,
    Array.map(accepted, (item) => item.dismissal)
  )
  const after = yield* Report.make(checkResult).pipe(Effect.provide(Report.FindingIdGenerator.layer))
  const comparison = Report.Comparison.make({
    before: report,
    after,
    acceptedIds: new Set(Array.map(accepted, (item) => item.findingId))
  })
  // Verification can complete even when extraction failed and the pass must abort.
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.TraitsViolationsBefore]: comparison.reported,
    [TelemetryConstants.TraitsViolationsAfter]: comparison.remaining + comparison.new
  })
  const defer = fixInconclusives && !verbose && after !== undefined && Report.hasInconclusive(after)
  if (!defer && Result.isSuccess(extraction) && (mode === "fix" || comparison.dismissed > 0)) {
    yield* printReport(after)
    if (!verbose) yield* printSummary(after, "inconclusive")
  }
  const showSuccess = !Report.needsAttention(after) && mode === "fix" && Result.isSuccess(extraction)
  yield* Display.diagnostic(Report.Comparison.render(comparison, mode), !showSuccess)
  if (Result.isFailure(extraction)) return yield* extraction.failure
  if (showSuccess) {
    const display = yield* Display.stdout
    yield* Display.log(Display.style({ display, color: "green", text: "No violations remain." }), true)
  }
  return { checkResult, report: after }
})
