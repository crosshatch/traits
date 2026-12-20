import { Array, Effect, Option, Record, Ref, Result } from "effect"

import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import * as SegmentResult from "../EvaluationResult/SegmentResult.ts"
import { CheckProgress } from "./CheckProgress.ts"
import * as Compliance from "./Compliance/decideCompliance.ts"
import { segmentResultFromOutcome } from "./Compliance/segmentResultFromOutcome.ts"

/** Returns one trait lookup per segment in input order. A provider rejection stops further requests across files. */
export const evaluatePack = Effect.fn("Evaluation.evaluatePack")(function* (
  pack: Compliance.Question,
  rejection: Ref.Ref<Option.Option<DecisionModelError>>
) {
  const incomplete = (result: SegmentResult.SegmentResult) => Array.map(pack.segments, () => () => result)
  const prior = yield* Ref.get(rejection)
  if (Option.isSome(prior)) {
    const progress = yield* CheckProgress
    progress?.skip(pack.segments.length * pack.traits.length)
    return incomplete(SegmentResult.unavailable)
  }
  return yield* Compliance.decideCompliance(pack).pipe(
    Effect.flatMap((decision) =>
      Effect.forEach(
        pack.segments,
        Effect.fnUntraced(function* (segment, index) {
          const outcomes = decision.outcomes[index]
          const entries = yield* Effect.forEach(
            pack.traits,
            ({ trait }) =>
              segmentResultFromOutcome(segment, outcomes?.[trait.name]).pipe(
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
    Effect.catchReason("AllowanceError", "Exhausted", () =>
      SegmentResult.allowanceExhausted.pipe(incomplete, Effect.succeed)
    ),
    Effect.catchTags({
      AiError: ({ reason }) =>
        reason.pipe(IncompleteAssessmentReason.fromAiReason, Result.fail, incomplete, Effect.succeed),
      DecisionModelError: (error) =>
        Ref.set(rejection, Option.some(error)).pipe(Effect.as(incomplete(SegmentResult.unavailable)))
    })
  )
})
