import { Effect, String } from "effect"

import * as Allowance from "../../Allowance/index.ts"
import * as AllowanceAmount from "./AllowanceAmount.ts"

export const request = AllowanceAmount.request({
  message: String.stripMargin(`
  | Run trait evaluations?
  |
  | Set the weekly allowance in USD across all worktrees. It is saved, and provider-reported decision costs from the last seven days count against it. When it is used up, you can raise it or keep the results so far.
  |
  | Declining hides evaluation and reflection across worktrees until you resume Traits. Cancelling pauses prompts for this session.
  |
  | Zero blocks new spending. -1 removes the weekly limit. Your decision model provider may charge for these requests. In-flight requests may exceed the limit. Keep the current missing-price policy unless you want to change it. Block (default) stops further requests under a finite limit. Warn counts only known costs, so actual charges may exceed the limit.
  `),
  title: Allowance.label,
  description: "The maximum decision model spend in USD over any seven days."
}).pipe(Effect.withSpan("AllowanceInit.request"))
