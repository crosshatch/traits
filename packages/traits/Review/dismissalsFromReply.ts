import { Array, Effect, Iterable, Record, Result, Schema as S, String } from "effect"

import { DismissalReason } from "../Assessment/DismissalReason.ts"
import type { Dismissal, PinnedAssessment } from "../Assessment/index.ts"
import { decideBatched } from "../Decision/decideBatched.ts"
import { type FindingId, type Violation, pinDismissal } from "../Report/index.ts"
import * as DismissalEvidenceDecision from "./DismissalEvidenceDecision.ts"
import { DismissalExtractionError } from "./DismissalExtractionError.ts"

export const dismissalsFromReply = Effect.fn("Review.dismissalsFromReply")(function* (
  findings: ReadonlyMap<FindingId, PinnedAssessment<Violation>>,
  reply: string
) {
  const dismissals: Array<PinnedAssessment<Dismissal>> = []
  if (reply.length === 0 || findings.size === 0) return dismissals
  const lines = Record.fromEntries(
    Array.map(String.split(reply, /\r?\n/u), (text, index) => [`line${index + 1}`, String.trim(text)] as const)
  )
  const candidates = Record.filter(lines, S.is(DismissalReason))
  if (Record.isEmptyRecord(candidates)) return yield* DismissalExtractionError.make({ reason: { _tag: "NoEvidence" } })
  const { outcomes } = yield* decideBatched({
    input: S.Record(S.String, S.String),
    value: lines,
    decisions: Record.fromIterableWith(findings, ([id, finding]) => [
      `finding${id}`,
      DismissalEvidenceDecision.make(finding, candidates)
    ]),
    onOversized: () => DismissalExtractionError.make({ reason: { _tag: "ReplyTooLarge" } })
  })
  const used = new Set<string>()
  for (const [id, finding] of findings) {
    const outcome = outcomes[`finding${id}`]
    if (outcome === undefined || Result.isFailure(outcome))
      return yield* DismissalExtractionError.make({ reason: { _tag: "InvalidResponse" } })
    const { label, probabilities } = outcome.success
    if (label === "none" || (probabilities[label] ?? 0) <= 0.5) continue
    const reason = candidates[label]
    if (reason === undefined || used.has(label))
      return yield* DismissalExtractionError.make({ reason: { _tag: "AmbiguousEvidence" } })
    used.add(label)
    // A leading verdict identifies its target. Later IDs may refer to related findings.
    const expected = `#${id}`
    const verdicts = String.matchAll(reason, /(?<target>#\d+)\s*[:—–-]?\s*(?:is\s+(?:a\s+)?)?false positive\b/giu)
    const [first, ...others] = verdicts
    const conflicting =
      first !== undefined && /^(?:[-*]\s+)?$/u.test(String.slice(reason, 0, first.index))
        ? first.groups?.target !== expected || others.length > 0
        : Iterable.some(String.matchAll(reason, /#\d+\b/gu), (match) => match[0] !== expected)
    if (conflicting) return yield* DismissalExtractionError.make({ reason: { _tag: "ConflictingIds" } })
    dismissals.push(pinDismissal(finding, reason))
  }
  return dismissals
})
