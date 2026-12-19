import { Effect, String } from "effect"

import * as BudgetAmount from "./BudgetAmount.ts"

export const request = BudgetAmount.request({
  message: String.stripMargin(`
  | Top off the evaluation budget?
  |
  | The session budget is spent. Add funds to continue checking, or decline to keep the results so far.
  |
  | This will consume your Crosshatch credits.
  `),
  title: "Top-off (US dollars)",
  description:
    "The additional spend, in US dollars, after which evaluations in this session ask the model nothing more."
}).pipe(Effect.withSpan("BudgetTopOff.request"))
