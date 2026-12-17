import { Effect, Option, String } from "effect"

import type { Budget } from "../../Budget/index.ts"
import * as BudgetAmount from "./BudgetAmount.ts"

export const request = BudgetAmount.request({
  message: String.stripMargin(`
  | Top off the evaluation budget?
  |
  | The budget for this session is spent, and some checks were left not assessed. Add to it to assess them, or decline to keep the results as they are.
  |
  | This will consume your Crosshatch credits.
  `),
  title: "Top-off (US dollars)",
  description:
    "The additional spend, in US dollars, after which evaluations in this session ask the model nothing more."
}).pipe(
  Effect.map((amount) => Option.some<Budget>(amount)),
  Effect.orElseSucceed(() => Option.none<Budget>()),
  Effect.withSpan("BudgetTopOff.request")
)
