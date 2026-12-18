import { Array, Effect, Record, Schema as S } from "effect"

import type { PreparedTrait } from "../../Evaluation/PreparedTrait.ts"
import { Location } from "../../schema/Location.ts"
import { WorkspacePath } from "../../schema/WorkspacePath.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import { decideBatched } from "../decideBatched.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"

const Source = S.Struct({
  id: S.Int,
  path: WorkspacePath,
  /** Omitted when the excerpt is the whole file. */
  location: Location.pipe(S.optionalKey),
  text: S.String
})

const key = (id: number, name: string) => `${id}:${name}`

/** Share source text across questions, then return each segment's own answers in source order. */
export const decideCompliance = Effect.fn("Decisions.decideCompliance")(function* (pack: {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}) {
  const sources = Array.map(pack.segments, (segment, id) => {
    const location = Segment.location(segment)
    return {
      id,
      path: segment.input.path,
      ...(location !== undefined && { location }),
      text: Segment.content(segment)
    }
  })
  const { outcomes, spend } = yield* decideBatched({
    input: S.Struct({ sources: S.NonEmptyArray(Source) }),
    value: { sources },
    decisions: Record.fromEntries(
      Array.flatMap(sources, ({ id }) =>
        Array.map(
          pack.traits,
          (prepared) => [key(id, prepared.trait.name), ComplianceDecision.make(prepared, id)] as const
        )
      )
    )
  })
  return {
    outcomes: Array.map(sources, ({ id }) =>
      Record.fromIterableWith(pack.traits, ({ trait }) => [trait.name, outcomes[key(id, trait.name)]])
    ),
    spend
  }
})
