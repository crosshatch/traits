import { Effect } from "effect"

import * as EvaluationContext from "./EvaluationContext.ts"
import type { EvaluatorInput } from "./EvaluatorInput.ts"

export const evaluate = Effect.fn(
  function* (_input: EvaluatorInput) {
    return yield* Effect.die("Trait evaluation is not implemented yet")
  },
  (effect, input) =>
    Effect.provide(
      effect,
      EvaluationContext.layer({
        agent: input.agent,
        budget: input.budget,
        threshold: input.threshold
      })
    )
)
