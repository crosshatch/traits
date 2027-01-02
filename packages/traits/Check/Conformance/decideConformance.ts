import * as Array from "effect/Array"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

import { Batches } from "../../Decision/index.ts"
import { type Reason, type ResolvedFile, WorkspacePath } from "../../schema/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type { Trait } from "../../Trait/index.ts"
import { trackPack } from "../CheckProgress.ts"
import * as ConformanceDecision from "./ConformanceDecision.ts"

export interface Question {
  readonly segment: Segment.Segment
  readonly dismissals?: ReadonlyMap<WorkspacePath, Reason>
  readonly traits: Array.NonEmptyReadonlyArray<ResolvedFile.ResolvedFile<Trait>>
}

/** Only the target segment is shared across trait questions, including retries. */
export const decideConformance = (pack: Question) => {
  const questions = new Map<string, WorkspacePath>(
    Array.map(pack.traits, (trait, index) => [ConformanceDecision.key(index), trait.pin.path] as const)
  )
  return Batches.stream({
    input: S.Struct({ path: WorkspacePath, text: S.String }),
    value: { path: pack.segment.input.path, text: Segment.content(pack.segment) },
    decisions: Record.fromEntries(
      Array.map(
        pack.traits,
        (trait, index) => [ConformanceDecision.key(index), ConformanceDecision.make(trait)] as const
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
        ([name, outcome]) => Array.map(Array.fromNullishOr(questions.get(name)), (trait) => ({ trait, outcome }))
      )
    ),
    Stream.withSpan("Check.decideConformance")
  )
}
