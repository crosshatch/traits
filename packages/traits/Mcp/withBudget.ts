import { Effect, Option, Result, Semaphore } from "effect"
import { McpSchema } from "effect/ai"

import { BudgetExhausted, CurrentBudget } from "../Budget/index.ts"
import type { BudgetPromptError } from "./Elicitations/BudgetAmount.ts"
import * as BudgetInit from "./Elicitations/BudgetInit.ts"
import * as BudgetTopOff from "./Elicitations/BudgetTopOff.ts"

/** Share session spend, but only remember a declined prompt for this tool call. */
export const withBudget = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const budget = yield* CurrentBudget
    const client = yield* McpSchema.McpServerClient
    const prompts = yield* Semaphore.make(1)
    let stopped = false
    let initialFailure: BudgetInit.BudgetDeclinedError | BudgetPromptError | undefined
    const check = Effect.gen(function* () {
      if (stopped) return yield* new BudgetExhausted()
      if (yield* Effect.isSuccess(budget.check)) return
      const initial = yield* budget.limit.pipe(Effect.map(Option.isNone))
      const amount = yield* Effect.result(initial ? BudgetInit.request.pipe(Effect.asSome) : BudgetTopOff.request)
      if (Result.isFailure(amount) || Option.isNone(amount.success)) {
        stopped = true
        if (Result.isFailure(amount)) {
          if (initial) initialFailure = amount.failure
          else yield* Effect.logWarning(amount.failure.message)
        }
        return yield* new BudgetExhausted()
      }
      yield* budget.add(amount.success.value)
      // In-flight requests may have spent more than the approved increase.
      yield* budget.check
    }).pipe(Effect.provideService(McpSchema.McpServerClient, client), (effect) => prompts.withPermit(effect))

    const result = yield* effect.pipe(Effect.provideService(CurrentBudget, { ...budget, check }), Effect.result)
    // Evaluation turns exhaustion into incomplete checks. Initial approval failures are tool errors.
    if (initialFailure !== undefined) return yield* initialFailure
    return yield* Effect.fromResult(result)
  })
