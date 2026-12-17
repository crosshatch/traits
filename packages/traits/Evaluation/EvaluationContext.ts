import { Context, Effect, Layer, Ref } from "effect"

export class EvaluationContext extends Context.Service<
  EvaluationContext,
  {
    readonly budget: number | undefined
    readonly spend: Ref.Ref<number>
  }
>()("traits/Evaluation/EvaluationContext") {}

export const layer = (input: { readonly budget?: number | undefined }) =>
  Layer.effect(
    EvaluationContext,
    Effect.gen(function* () {
      return {
        budget: input.budget,
        spend: yield* Ref.make(0)
      }
    })
  )
