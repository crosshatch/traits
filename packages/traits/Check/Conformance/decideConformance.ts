import * as Array from "effect/Array"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

import { Batches } from "../../Decision/index.ts"
import { PositionRange, WorkspacePath } from "../../schema/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import { trackPack } from "../CheckProgress.ts"
import type { PreparedTrait } from "../PreparedTrait.ts"
import * as ConformanceDecision from "./ConformanceDecision.ts"

export interface Question {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}

/** Share source text across questions and emit each request's answers as it returns, placed by segment and trait. */
export const decideConformance = (pack: Question) => {
  const sources = Array.map(pack.segments, (segment, id) => {
    const location = Segment.location(segment)
    return {
      id,
      path: segment.input.path,
      ...(location && { location }),
      text: Segment.content(segment)
    }
  })
  const questions = new Map<string, { readonly segment: number; readonly trait: WorkspacePath }>(
    Array.flatMap(sources, ({ id }) =>
      Array.map(
        pack.traits,
        (prepared, index) =>
          [ConformanceDecision.key(id, index), { segment: id, trait: prepared.resolved.pin.path }] as const
      )
    )
  )
  return Batches.stream({
    input: S.Struct({
      sources: S.NonEmptyArray(
        S.Struct({
          id: S.Natural,
          path: WorkspacePath,
          /** Omitted when the excerpt is the whole file. */
          location: PositionRange.PositionRange.pipe(S.optionalKey),
          text: S.String
        })
      )
    }),
    value: { sources },
    decisions: Record.fromEntries(
      Array.flatMap(sources, ({ id }) =>
        Array.map(
          pack.traits,
          (prepared, index) => [ConformanceDecision.key(id, index), ConformanceDecision.make(prepared, id)] as const
        )
      )
    )
  }).pipe(
    Stream.map((batch) => ({
      outcomes: Result.getOrElse(batch, (failure) =>
        Record.fromIterableWith(failure.questions, (name) => [name, Result.fail(failure.error)])
      )
    })),
    trackPack(pack),
    Stream.map((decided) =>
      Array.flatMap(
        Record.toEntries<string, ConformanceDecision.ConformanceOutcome>(decided.outcomes),
        ([name, outcome]) =>
          Array.map(Array.fromNullishOr(questions.get(name)), (question) => ({ ...question, outcome }))
      )
    ),
    Stream.withSpan("Check.decideConformance")
  )
}
