import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as S from "effect/Schema"
import * as String from "effect/String"

import type { PinnedAssessment } from "../../Assessment/index.ts"
import { Batches } from "../../Decision/index.ts"
import { type FindingId, type Suspicion, pinDismissal } from "../../Report/index.ts"
import { Reason } from "../../schema/index.ts"
import { TelemetryConstants } from "../../Telemetry/index.ts"
import { DismissalExtractionError, ExtractionErrorReason } from "./DismissalExtractionError.ts"
import type { DismissalProposal } from "./DismissalProposal.ts"
import { makeEvidenceDecision } from "./makeEvidenceDecision.ts"

export const fromReply = Effect.fn("Review.dismissalsFromReply")(
  function* (findings: ReadonlyMap<FindingId, PinnedAssessment<Suspicion>>, reply: string) {
    yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsDismissalsCandidates, findings.size)
    const dismissals: Array<DismissalProposal> = []
    if (String.isEmpty(reply) || findings.size === 0) {
      return dismissals
    }
    const lines = Record.fromEntries(
      Array.map(String.split(reply, /\r?\n/u), (text, index) => [`line${index + 1}`, String.trim(text)] as const)
    )
    const candidates = Record.filter(lines, S.is(Reason))
    if (Record.isEmptyRecord(candidates)) {
      return yield* DismissalExtractionError.make({ reason: ExtractionErrorReason.cases.NoEvidence.make({}) })
    }
    const batch = {
      input: S.Record(S.String, S.String),
      value: lines,
      decisions: Record.fromIterableWith(findings, ([id, finding]) => [
        `finding${id}`,
        makeEvidenceDecision(finding, candidates)
      ])
    }
    yield* Batches.assertFits(batch).pipe(
      Effect.catchTags({
        BatchOversizedError: () =>
          DismissalExtractionError.make({ reason: ExtractionErrorReason.cases.ReplyTooLarge.make({}) })
      })
    )
    const outcomes = yield* Batches.stream(batch).pipe(Batches.collect)
    const used = new Set<string>()
    for (const [id, finding] of findings) {
      const outcome = outcomes[`finding${id}`]
      if (outcome === undefined || Result.isFailure(outcome)) {
        return yield* DismissalExtractionError.make({
          reason: ExtractionErrorReason.cases.InvalidResponse.make({})
        })
      }
      const { label, probabilities } = outcome.success
      if (label === "none" || (probabilities[label] ?? 0) <= 0.5) {
        continue
      }
      const reason = candidates[label]
      // Later IDs may be cross-references in the explanation.
      const target = reason === undefined ? undefined : /#\d+\b/u.exec(reason)?.[0]
      if (target !== undefined && target !== `#${id}`) {
        continue
      }
      if (reason === undefined || used.has(label)) {
        return yield* DismissalExtractionError.make({
          reason: ExtractionErrorReason.cases.AmbiguousEvidence.make({})
        })
      }
      used.add(label)
      dismissals.push({
        dismissal: pinDismissal(finding, reason),
        findingId: id
      })
    }
    return dismissals
  },
  Effect.tap((items) => Effect.annotateCurrentSpan(TelemetryConstants.TraitsDismissalsExtracted, items.length))
)
