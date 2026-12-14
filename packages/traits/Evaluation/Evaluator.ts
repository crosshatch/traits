import { Effect } from "effect"

import type { Evaluation } from "../Evaluation/Evaluation.ts"
import * as EvaluationContext from "../Evaluation/EvaluationContext.ts"
import type { EvaluatorInput } from "./EvaluatorInput.ts"

export const evaluate = Effect.fn(
  function* (input: EvaluatorInput) {
    // 1. resolve traits and inputs
    yield* Effect.log(input)
    return {
      fileEvaluations: null!,
      traits: null!
    } satisfies Evaluation
  },
  (effect, input) =>
    Effect.provide(
      effect,
      EvaluationContext.layer({
        budget: input.budget,
        threshold: input.threshold
      })
    )
)
