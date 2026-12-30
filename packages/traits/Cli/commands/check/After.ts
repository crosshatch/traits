import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as String from "effect/String"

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

/** Has the agent review the suspicions for false positives and dismisses the ones it confirms. */
export const run = Effect.fn("Cli.Check.after")(function* ({
  before,
  report
}: {
  readonly before: Check.CheckResult
  readonly report: Report.Report
}) {
  const byId = Report.indexFindings({ report, checkResult: before })
  if (byId.size === 0) {
    return { checkResult: before, report }
  }
  const prompt = yield* Review.toPrompt(report)
  yield* Display.diagnostic(`Checking ${Format.pluralize(byId.size, "suspicion")} for false positives…`, true)
  const reply = yield* Agent.use((agent) => agent.run(prompt)).pipe(
    Progress.withAgentProgress,
    Effect.catchTags({
      TimeoutError: (cause) =>
        IncompleteCheckError.make({ reason: IncompleteCheckErrorReason.cases.AgentTimeout.make({ cause }) })
    })
  )
  yield* Display.endSection
  if (String.isNonEmpty(reply)) {
    yield* Display.diagnostic(reply, true)
  }
  const proposals = yield* Review.Dismissal.fromReply(byId, reply).pipe(
    Effect.catchTags({
      AiError: (cause) =>
        IncompleteCheckError.make({
          reason: IncompleteCheckErrorReason.cases.DismissalExtractionFailed.make({ cause })
        })
    })
  )
  const accepted = yield* Review.Dismissal.accept({ model: before.context.model, proposals, current: before })
  const checkResult = Check.withDismissals(
    before,
    Array.map(accepted, (item) => item.dismissal)
  )
  const after = yield* Report.make(checkResult).pipe(Effect.provide(Report.FindingIdGenerator.layer))
  const comparison = Report.Comparison.make({
    before: report,
    acceptedIds: new Set(Array.map(accepted, (item) => item.findingId))
  })
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.TraitsSuspicionsBefore]: comparison.reported,
    [TelemetryConstants.TraitsSuspicionsAfter]: comparison.remaining
  })
  if (comparison.dismissed > 0 && after !== undefined) {
    yield* printReport(after)
    if (!(yield* Verbose)) {
      yield* printSummary(after, "uncertain")
    }
  }
  yield* Display.diagnostic(Report.Comparison.render(comparison), true)
  return { checkResult, report: after }
})
