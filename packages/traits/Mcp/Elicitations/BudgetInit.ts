import { Effect, Schema as S, String } from "effect"

import * as BudgetAmount from "./BudgetAmount.ts"

export class BudgetDeclinedError extends S.TaggedError<BudgetDeclinedError>()("BudgetDeclinedError", {}) {
  override get message() {
    return "No budget was approved for this session, so nothing was evaluated."
  }
}

export const request = BudgetAmount.request({
  message: String.stripMargin(`
  | Run trait evaluations?
  |
  | Set the budget for this session. Once it is spent, evaluations ask the model nothing more, and what was not asked is left not assessed.
  |
  | This will consume your Crosshatch credits.
  `),
  title: "Budget (US dollars)",
  description: "The spend, in US dollars, after which evaluations in this session ask the model nothing more."
}).pipe(
  Effect.mapError(() => BudgetDeclinedError.make({})),
  Effect.withSpan("BudgetInit.request")
)
