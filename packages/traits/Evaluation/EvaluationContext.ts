import { Context, Effect, Layer, Ref } from "effect"

import * as TraitsConfig from "../TraitsConfig/index.ts"

export class EvaluationContext extends Context.Service<
  EvaluationContext,
  {
    readonly config: TraitsConfig.TraitsConfig
    readonly budget: number | undefined
    readonly spend: Ref.Ref<number>
  }
>()("traits/Evaluation/EvaluationContext") {}

export const layer = (input: { readonly budget?: number | undefined }) =>
  Layer.effect(
    EvaluationContext,
    Effect.gen(function* () {
      return {
        config: yield* TraitsConfig.load,
        budget: input.budget,
        spend: yield* Ref.make(0)
      }
    })
  )
