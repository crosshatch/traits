import { Array, Effect, Record, Result, Schema as S, String } from "effect"

import type { Dispute } from "../Assessment/Dispute.ts"
import { DisputeReason } from "../Assessment/DisputeReason.ts"
import { decideBatched } from "../Decision/decideBatched.ts"
import { disputeFor, type Finding, findings } from "../Report/Finding.ts"
import type { FindingId, Report } from "../Report/Report.ts"
import * as DisputeExtractionDecision from "./DisputeExtractionDecision.ts"
import { ExtractionError } from "./ExtractionError.ts"

export const extractDisputes = Effect.fn("Review.extractDisputes")(function* (report: Report, reply: string) {
  const disputes: Array<Dispute> = []
  if (reply.length === 0) return disputes
  const items = new Map<FindingId, Finding>()
  for (const finding of findings(report)) {
    const { id } = finding.violation
    if (id === undefined) continue
    if (items.has(id)) return yield* ExtractionError.make({ reason: { _tag: "ConflictingIds" } })
    items.set(id, finding)
  }
  if (items.size === 0) return disputes
  const lines = Record.fromEntries(
    Array.map(String.split(reply, /\r?\n/u), (text, index) => [`line${index + 1}`, String.trim(text)] as const)
  )
  const candidates = Record.filter(lines, S.is(DisputeReason))
  if (Record.isEmptyRecord(candidates)) return yield* ExtractionError.make({ reason: { _tag: "NoEvidence" } })
  const { outcomes } = yield* decideBatched({
    input: S.Record(S.String, S.String),
    value: lines,
    decisions: Record.fromIterableWith(items, ([id, finding]) => [
      `finding${id}`,
      DisputeExtractionDecision.make(finding, candidates)
    ]),
    onOversized: () => ExtractionError.make({ reason: { _tag: "ReplyTooLarge" } })
  })
  const used = new Set<string>()
  for (const [id, item] of items) {
    const outcome = outcomes[`finding${id}`]
    if (outcome === undefined || Result.isFailure(outcome))
      return yield* ExtractionError.make({ reason: { _tag: "InvalidResponse" } })
    const { label, probabilities } = outcome.success
    if (label === "none" || (probabilities[label] ?? 0) <= 0.5) continue
    const reason = candidates[label]
    if (reason === undefined || used.has(label))
      return yield* ExtractionError.make({ reason: { _tag: "AmbiguousEvidence" } })
    used.add(label)
    // A selected line cannot override the agent's explicit reference to another finding.
    for (const match of String.matchAll(reason, /#[0-9]+\b/gu)) {
      if (match[0] !== `#${id}`) return yield* ExtractionError.make({ reason: { _tag: "ConflictingIds" } })
    }
    disputes.push(disputeFor(item, reason))
  }
  return disputes
})
