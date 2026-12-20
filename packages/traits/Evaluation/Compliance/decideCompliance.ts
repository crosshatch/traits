import { Array, Effect, Record, Schema as S } from "effect"

import type { DecisionSpend } from "../../Allowance/DecisionSpend.ts"
import { collectBatches, streamBatches } from "../../Decision/decideBatched.ts"
import { PositionRange } from "../../schema/PositionRange.ts"
import { WorkspacePath } from "../../schema/WorkspacePath.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type { TraitName } from "../../Trait/index.ts"
import { trackPack } from "../CheckProgress.ts"
import type { PreparedTrait } from "../PreparedTrait.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"

export interface Question {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}

export interface Answer {
  readonly outcomes: Array.NonEmptyReadonlyArray<
    Readonly<Record<TraitName, ComplianceDecision.ComplianceOutcome | undefined>>
  >
  readonly spend: DecisionSpend
}

const Source = S.Struct({
  id: S.Int,
  path: WorkspacePath,
  /** Omitted when the excerpt is the whole file. */
  location: PositionRange.pipe(S.optionalKey),
  text: S.String
})

/** Share source text across questions, then return each segment's own answers in source order. */
export const decideCompliance = Effect.fn("Evaluation.decideCompliance")(function* (pack: Question) {
  const sources = Array.map(pack.segments, (segment, id) => {
    const location = Segment.location(segment)
    return {
      id,
      path: segment.input.path,
      ...(location !== undefined && { location }),
      text: Segment.content(segment)
    }
  })
  const { outcomes, spend } = yield* streamBatches({
    input: S.Struct({ sources: S.NonEmptyArray(Source) }),
    value: { sources },
    decisions: Record.fromEntries(
      Array.flatMap(sources, ({ id }) =>
        Array.map(
          pack.traits,
          (prepared) =>
            [ComplianceDecision.key(id, prepared.trait.name), ComplianceDecision.make(prepared, id)] as const
        )
      )
    )
  }).pipe(trackPack(pack), collectBatches)
  const answer: Answer = {
    outcomes: Array.map(sources, ({ id }) =>
      Record.fromIterableWith(pack.traits, ({ trait }) => [
        trait.name,
        outcomes[ComplianceDecision.key(id, trait.name)]
      ])
    ),
    spend
  }
  return answer
})
