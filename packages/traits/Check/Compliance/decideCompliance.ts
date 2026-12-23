import { Array, Effect, Record, Result, Stream } from "effect"

import type { RetrievalRequest } from "../../Retrieval/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import { trackPack } from "../CheckProgress.ts"
import type { PreparedTrait } from "../PreparedTrait.ts"
import { classify } from "./classify.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"
import type { ReplayEntry } from "./EvidenceCache.ts"
import { EvidenceRouting, type EvidenceTarget } from "./EvidenceRouting.ts"
import { routeEvidence } from "./routeEvidence.ts"

export interface Question {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}

/** Share source text across questions and emit each request's answers as it returns, placed by segment and trait. */
export const decideCompliance = Effect.fn("Check.decideCompliance")(function* (pack: Question) {
  const sources = Array.map(pack.segments, (segment, id) => {
    const location = Segment.location(segment)
    return {
      id,
      path: segment.input.path,
      ...(location && { location }),
      text: Segment.content(segment)
    }
  })
  const targets = new Map<string, EvidenceTarget>()
  for (const [id, segment] of pack.segments.entries()) {
    for (const [index, prepared] of pack.traits.entries()) {
      targets.set(ComplianceDecision.key(id, index), { id, segment, prepared })
    }
  }
  const input = { sources }
  const routing = yield* EvidenceRouting
  const decisions: Record<string, ComplianceDecision.ComplianceDecision> = {}
  const cached: Record<string, ComplianceDecision.ComplianceOutcome> = {}
  const entries = new Map<string, ReplayEntry>()
  const mandatory = new Map<string, ReadonlyArray<RetrievalRequest>>()
  const refresh = new Map<string, ReplayEntry>()
  for (const [name, target] of targets) {
    const { prepared, id, segment } = target
    if (routing !== undefined) {
      const required = routing.required?.(segment, prepared.resolved.pin.path) ?? []
      mandatory.set(name, required)
      // Agent preludes can observe untracked state and cannot be replayed.
      if (prepared.enrichment === undefined) {
        const entry = yield* routing.open(input, target, required)
        if (entry.cached !== undefined) {
          cached[name] = Result.succeed(entry.cached)
          continue
        }
        if (entry.refreshed !== undefined) {
          refresh.set(name, entry)
          continue
        }
        entries.set(name, entry)
      }
    }
    decisions[name] = ComplianceDecision.make(prepared, id)
  }
  const hits = Record.isEmptyRecord(cached) ? Stream.empty : Stream.succeed(cached)
  const changed =
    refresh.size === 0 ? Stream.empty : Stream.fromEffect(routeEvidence(input, targets, {}, refresh, mandatory))
  const fresh = Record.isEmptyRecord(decisions)
    ? Stream.empty
    : classify(input, decisions).pipe(
        Stream.mapEffect((initial) => routeEvidence(input, targets, initial, entries, mandatory))
      )
  return hits.pipe(
    Stream.concat(changed),
    Stream.concat(fresh),
    Stream.map((outcomes) => ({ outcomes })),
    trackPack(pack),
    Stream.map(({ outcomes }) =>
      Array.flatMap(Record.toEntries(outcomes), ([name, outcome]: [string, ComplianceDecision.ComplianceOutcome]) =>
        Array.map(Array.fromNullishOr(targets.get(name)), ({ id, prepared }) => ({
          segment: id,
          trait: prepared.resolved.pin.path,
          outcome
        }))
      )
    )
  )
}, Stream.unwrap)
