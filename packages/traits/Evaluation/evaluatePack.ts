import { Array, Effect, Option, Record, Ref, Result } from "effect"

import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import * as SegmentResult from "../EvaluationResult/SegmentResult.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { decideCompliance } from "./Compliance/decideCompliance.ts"
import { segmentResultFromOutcome } from "./Compliance/segmentResultFromOutcome.ts"

/** Returns one trait lookup per segment in input order. A provider rejection stops further requests across files. */
export const evaluatePack = Effect.fn("Evaluation.evaluatePack")(function* (
  pack: Parameters<typeof decideCompliance>[0],
  rejection: Ref.Ref<Option.Option<DecisionModelError>>
) {
  const config = yield* CurrentTraitsConfig
  const incomplete = (result: SegmentResult.SegmentResult) => Array.map(pack.segments, () => () => result)
  const prior = yield* Ref.get(rejection)
  if (Option.isSome(prior)) return incomplete(SegmentResult.unavailable)
  return yield* decideCompliance(pack).pipe(
    Effect.flatMap((decision) =>
      Effect.forEach(
        pack.segments,
        Effect.fnUntraced(function* (segment, index) {
          const outcomes = decision.outcomes[index]
          const entries = yield* Effect.forEach(
            pack.traits,
            ({ trait }) =>
              segmentResultFromOutcome(segment, outcomes?.[trait.name], config.threshold).pipe(
                Effect.map((result) => [trait.name, result] as const)
              ),
            { concurrency: "unbounded" }
          )
          const byTrait: Record<string, SegmentResult.SegmentResult> = Record.fromEntries(entries)
          return (name: string) => byTrait[name] ?? SegmentResult.invalid
        }),
        { concurrency: "unbounded" }
      )
    ),
    Effect.catchTags({
      BudgetExhausted: () => SegmentResult.budgetExhausted.pipe(incomplete, Effect.succeed),
      AiError: ({ reason }) =>
        reason.pipe(IncompleteAssessmentReason.fromAiReason, Result.fail, incomplete, Effect.succeed),
      DecisionModelError: (error) =>
        Ref.set(rejection, Option.some(error)).pipe(Effect.as(incomplete(SegmentResult.unavailable)))
    })
  )
})
