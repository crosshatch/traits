import { Array, Effect, Record, Stream } from "effect"

import * as Segment from "../../Segmentation/Segment.ts"
import { trackPack } from "../CheckProgress.ts"
import type { PreparedTrait } from "../PreparedTrait.ts"
import { classify } from "./classify.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"
import type { EvidenceTarget } from "./EvidenceRouting.ts"
import { routeEvidence } from "./routeEvidence.ts"

export interface Question {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}

/** Share source text across questions and emit each request's answers as it returns, placed by segment and trait. */
export const decideCompliance = (pack: Question) => {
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
  const decisions = Record.fromIterableWith(targets, ([name, { prepared, id }]) => [
    name,
    ComplianceDecision.make(prepared, id)
  ])
  return classify(input, decisions).pipe(
    Stream.mapEffect((initial) =>
      routeEvidence(input, targets, initial).pipe(Effect.map((outcomes) => ({ outcomes })))
    ),
    trackPack(pack),
    Stream.map(({ outcomes }) =>
      Array.flatMap(Record.toEntries(outcomes), ([name, outcome]: [string, ComplianceDecision.ComplianceOutcome]) =>
        Array.map(Array.fromNullishOr(targets.get(name)), ({ id, prepared }) => ({
          segment: id,
          trait: prepared.resolved.pin.path,
          outcome
        }))
      )
    ),
    Stream.withSpan("Check.decideCompliance")
  )
}
