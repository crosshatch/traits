import { Context, Effect, Layer, Ref } from "effect"

import { Threshold } from "../schema/Threshold.ts"
import type { AgentConfig } from "../TraitsConfig/AgentConfig.ts"

export class EvaluationContext extends Context.Service<
  EvaluationContext,
  {
    readonly agent: AgentConfig | undefined
    readonly budget?: number | undefined
    readonly spend: Ref.Ref<number>
    readonly threshold: Threshold
  }
>()("traits/Evaluation/EvaluationContext") {}

export const layer = (input: {
  readonly agent?: AgentConfig | undefined
  readonly budget?: number | undefined
  readonly threshold?: Threshold | undefined
}) =>
  Layer.effect(
    EvaluationContext,
    Effect.gen(function* () {
      return {
        agent: input.agent,
        budget: input.budget,
        spend: yield* Ref.make(0),
        threshold: input.threshold ?? (yield* Threshold.makeEffect(0.5))
      }
    })
  )
