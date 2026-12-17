import { Context, Effect, Layer, Option, Ref } from "effect"

import type { Budget } from "./Budget.ts"

export class CurrentBudget extends Context.Service<
  CurrentBudget,
  {
    /** None until a budget is approved, and nothing may be spent until then. */
    readonly limit: Effect.Effect<Option.Option<Budget>>
    readonly remaining: Effect.Effect<number>
    readonly add: (amount: Budget) => Effect.Effect<void>
    readonly charge: (cost: number) => Effect.Effect<void>
  }
>()("traits/Budget/CurrentBudget") {}

export const layer = (limit?: Budget) =>
  Layer.effect(
    CurrentBudget,
    Effect.gen(function* () {
      const state = yield* Ref.make({ limit: Option.fromUndefinedOr(limit), spend: 0 })
      return {
        limit: Ref.get(state).pipe(Effect.map(({ limit }) => limit)),
        remaining: Ref.get(state).pipe(Effect.map(({ limit, spend }) => Option.getOrElse(limit, () => 0) - spend)),
        add: (amount) =>
          Ref.update(state, ({ limit, spend }) => ({
            limit: Option.some(Option.getOrElse(limit, () => 0) + amount),
            spend
          })),
        charge: (cost) => Ref.update(state, ({ limit, spend }) => ({ limit, spend: spend + cost }))
      }
    })
  )
