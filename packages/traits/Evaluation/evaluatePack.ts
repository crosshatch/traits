import { Array, Effect, Option, Ref, Result } from "effect"

import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import * as SegmentResult from "../EvaluationResult/SegmentResult.ts"
import type { TraitName } from "../Trait/Trait.ts"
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
    Effect.flatMap(({ outcomes }) =>
      Effect.forEach(
        pack.segments,
        Effect.fnUntraced(function* (segment, index) {
          const results = new Map<TraitName, SegmentResult.SegmentResult>()
          for (const { trait } of pack.traits) {
            const result = yield* segmentResultFromOutcome(segment, outcomes[index]?.[trait.name])
            results.set(trait.name, result)
          }
          return (name: TraitName) => results.get(name) ?? SegmentResult.invalid
        }),
        { concurrency: 1 }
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
