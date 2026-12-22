import { Array, Match, Record, Result, Schema as S, Stream } from "effect"

import * as IncompleteAssessmentReason from "../../Assessment/IncompleteAssessmentReason.ts"
import * as Batches from "../../Decision/Batches.ts"
import { PositionRange, WorkspacePath } from "../../schema/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import { trackPack } from "../CheckProgress.ts"
import type { PreparedTrait } from "../PreparedTrait.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"

export interface Question {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}

const Source = S.Struct({
  id: S.Int,
  path: WorkspacePath,
  /** Omitted when the excerpt is the whole file. */
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  text: S.String
})

/**
 * Share source text across questions, and emit each request's answers as it returns, each placed by its segment's
 * position in the pack and its trait.
 */
export const decideCompliance = (pack: Question) => {
  const unanswered = IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({})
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
        ({ resolved }, index) =>
          [ComplianceDecision.key(id, index), { segment: id, trait: resolved.file.path }] as const
      )
    )
  )
  return Batches.stream({
    input: S.Struct({ sources: S.NonEmptyArray(Source) }),
    value: { sources },
    decisions: Record.fromEntries(
      Array.flatMap(sources, ({ id }) =>
        Array.map(
          pack.traits,
          (prepared, index) => [ComplianceDecision.key(id, index), ComplianceDecision.make(prepared, id)] as const
        )
      )
    )
  }).pipe(
    Stream.map((batch) => ({
      outcomes: Result.match(batch, {
        onSuccess: Record.map(Result.mapError(() => unanswered)),
        onFailure: ({ questions: names, error }) => {
          const reason = Match.valueTags(error, {
            AiError: ({ reason }) => IncompleteAssessmentReason.fromAiReason(reason),
            DecisionSpendError: () => unanswered
          })
          return Record.fromIterableWith(names, (name) => [name, Result.fail(reason)])
        }
      })
    })),
    trackPack(pack),
    Stream.map(({ outcomes }) =>
      Array.flatMap(Record.toEntries(outcomes), ([name, outcome]: [string, ComplianceDecision.ComplianceOutcome]) =>
        Array.map(Array.fromNullishOr(questions.get(name)), (question) => ({ ...question, outcome }))
      )
    ),
    Stream.withSpan("Evaluation.decideCompliance")
  )
}
