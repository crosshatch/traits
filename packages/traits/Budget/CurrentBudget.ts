import { Context, Data, Effect, Layer, Option, Ref, Runtime } from "effect"
import { CliError } from "effect/cli"

import type { Budget } from "./Budget.ts"
import * as DecisionSpend from "./DecisionSpend.ts"

export class BudgetExhausted extends Data.TaggedError("BudgetExhausted") {
  override readonly [Runtime.errorExitCode] = 2
  override readonly message = "The evaluation budget was exhausted."
  override get [CliError.userMessage]() {
    return this.message
  }
}

export class CurrentBudget extends Context.Service<
  CurrentBudget,
  {
    /** None until a budget is approved, and nothing may be spent until then. */
    readonly limit: Effect.Effect<Option.Option<Budget>>
    /** Check the latest spend before starting work. Requests already in flight may still incur costs. */
    readonly check: Effect.Effect<void, BudgetExhausted>
    readonly add: (amount: Budget) => Effect.Effect<void>
    readonly spend: Effect.Effect<DecisionSpend.DecisionSpend>
    readonly charge: (usage: DecisionSpend.DecisionSpend) => Effect.Effect<void>
  }
>()("traits/Budget/CurrentBudget") {}

export const layer = (limit?: Budget) =>
  Layer.effect(
    CurrentBudget,
    Effect.gen(function* () {
      const state = yield* Ref.make({ limit: Option.fromUndefinedOr(limit), spend: DecisionSpend.empty })
      return {
        limit: Ref.get(state).pipe(Effect.map(({ limit }) => limit)),
        check: Ref.get(state).pipe(
          Effect.flatMap(({ limit, spend }) =>
            Option.isNone(limit) || spend.cost >= limit.value ? new BudgetExhausted() : Effect.void
          )
        ),
        spend: Ref.get(state).pipe(Effect.map(({ spend }) => spend)),
        add: (amount) =>
          Ref.update(state, ({ limit, spend }) => ({
            limit: Option.some(Option.getOrElse(limit, () => 0) + amount),
            spend
          })),
        charge: (usage) => Ref.update(state, ({ limit, spend }) => ({ limit, spend: DecisionSpend.add(spend, usage) }))
      }
    })
  )
