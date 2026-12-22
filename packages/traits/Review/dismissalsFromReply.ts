import { Array, Effect, Record, Result, Schema as S, String } from "effect"

import type { Dismissal, PinnedAssessment } from "../Assessment/index.ts"
import * as Batches from "../Decision/Batches.ts"
import { type FindingId, type Violation, pinDismissal } from "../Report/index.ts"
import { Reason } from "../schema/index.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import * as DismissalEvidenceDecision from "./DismissalEvidenceDecision.ts"
import { DismissalExtractionError, DismissalExtractionErrorReason } from "./DismissalExtractionError.ts"

export interface Proposal {
  readonly dismissal: PinnedAssessment<Dismissal>
  readonly findingId: FindingId
}

export const dismissalsFromReply = Effect.fn("Review.dismissalsFromReply")(
  function* (findings: ReadonlyMap<FindingId, PinnedAssessment<Violation>>, reply: string) {
    yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsDismissalsCandidates, findings.size)
    const dismissals: Array<Proposal> = []
    if (reply.length === 0 || findings.size === 0) return dismissals
    const lines = Record.fromEntries(
      Array.map(String.split(reply, /\r?\n/u), (text, index) => [`line${index + 1}`, String.trim(text)] as const)
    )
    const candidates = Record.filter(lines, S.is(Reason))
    if (Record.isEmptyRecord(candidates))
      return yield* DismissalExtractionError.make({ reason: DismissalExtractionErrorReason.cases.NoEvidence.make({}) })
    const batch = {
      input: S.Record(S.String, S.String),
      value: lines,
      decisions: Record.fromIterableWith(findings, ([id, finding]) => [
        `finding${id}`,
        DismissalEvidenceDecision.make(finding, candidates)
      ])
    }
    yield* Batches.assertFits(batch).pipe(
      Effect.catchTags({
        BatchOversizedError: () =>
          DismissalExtractionError.make({ reason: DismissalExtractionErrorReason.cases.ReplyTooLarge.make({}) })
      })
    )
    const outcomes = yield* Batches.stream(batch).pipe(Batches.collect)
    const used = new Set<string>()
    for (const [id, finding] of findings) {
      const outcome = outcomes[`finding${id}`]
      if (outcome === undefined || Result.isFailure(outcome))
        return yield* DismissalExtractionError.make({
          reason: DismissalExtractionErrorReason.cases.InvalidResponse.make({})
        })
      const { label, probabilities } = outcome.success
      if (label === "none" || (probabilities[label] ?? 0) <= 0.5) continue
      const reason = candidates[label]
      if (reason === undefined || used.has(label))
        return yield* DismissalExtractionError.make({
          reason: DismissalExtractionErrorReason.cases.AmbiguousEvidence.make({})
        })
      used.add(label)
      // Later IDs may be cross-references in the explanation.
      const target = /#\d+\b/u.exec(reason)?.[0]
      if (target !== undefined && target !== `#${id}`)
        return yield* DismissalExtractionError.make({
          reason: DismissalExtractionErrorReason.cases.ConflictingIds.make({})
        })
      dismissals.push({
        dismissal: pinDismissal(finding, reason),
        findingId: id
      })
    }
    return dismissals
  },
  Effect.tap((items) => Effect.annotateCurrentSpan(TelemetryConstants.TraitsDismissalsExtracted, items.length))
)
