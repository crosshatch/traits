import { Effect, String } from "effect"

import * as AllowanceAmount from "./AllowanceAmount.ts"

export const request = AllowanceAmount.request({
  message: String.stripMargin(`
  | Raise the weekly decision model allowance?
  |
  | This week's allowance for the checkout is used up. Raise the weekly USD limit to continue checking, or decline to keep the results so far. The new limit is saved.
  |
  | Declining hides evaluation and reflection across worktrees until you resume Traits. Cancelling pauses prompts for this session.
  |
  | -1 removes the weekly limit. Your decision model provider may charge for these requests. In-flight requests may exceed the limit. Keep the current missing-price policy unless you want to change it. Block (default) stops further requests under a finite limit. Warn counts only known costs, so actual charges may exceed the limit.
  `),
  title: "Raise the weekly limit by (USD)",
  description: "The amount in USD to add to the weekly limit across worktrees."
}).pipe(Effect.withSpan("AllowanceTopOff.request"))
