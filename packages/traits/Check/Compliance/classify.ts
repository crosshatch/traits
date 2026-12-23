import { Match, Record, Result, Schema as S, Stream } from "effect"
import type { Decision } from "effect/ai"

import { IncompleteAssessmentReason } from "../../Assessment/index.ts"
import * as Batches from "../../Decision/Batches.ts"
import { PositionRange, WorkspacePath } from "../../schema/index.ts"

const ClassificationInput = S.Struct({
  sources: S.NonEmptyArray(
    S.Struct({
      id: S.Int,
      path: WorkspacePath,
      location: PositionRange.PositionRange.pipe(S.optionalKey),
      text: S.String
    })
  )
})

export type ClassificationInput = typeof ClassificationInput.Type
export const unanswered = IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({})

type Answers<Label extends string> = Record<
  string,
  Result.Result<Decision.ClassifyAnswer<Label>, IncompleteAssessmentReason.IncompleteAssessmentReason>
>

/** Every stage uses the same funding, batching and per-question failure handling. */
export const classify = <Label extends string>(
  value: ClassificationInput,
  decisions: Readonly<Record<string, Decision.Classify<Label>>>
) =>
  Batches.stream({ input: ClassificationInput, value, decisions }).pipe(
    Stream.map((batch): Answers<Label> =>
      Result.match(batch, {
        onSuccess: Record.map(Result.mapError(() => unanswered)),
        onFailure: ({ questions: names, error }) => {
          const reason = Match.valueTags(error, {
            AiError: ({ reason }) => IncompleteAssessmentReason.fromAiReason(reason),
            DecisionSpendError: () => unanswered
          })
          return Record.fromIterableWith(names, (name) => [name, Result.fail(reason)])
        }
      })
    )
  )
