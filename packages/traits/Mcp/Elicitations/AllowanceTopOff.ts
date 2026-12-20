import { Effect, String } from "effect"

import * as AllowanceAmount from "./AllowanceAmount.ts"

export const request = AllowanceAmount.request({
  message: String.stripMargin(`
  | Raise the weekly decision model allowance?
  |
  | This week's allowance for the checkout is used up. Raise the weekly limit to continue checking, or decline to keep the results so far. The new limit is saved.
  |
  | Declining pauses prompts for this session. To see the prompt again, ask your agent to resume Traits.
  |
  | Your decision model provider may charge for these requests.
  `),
  title: "Raise the weekly limit by (tokens)",
  description: "The tokens to add to the weekly limit of this checkout."
}).pipe(Effect.withSpan("AllowanceTopOff.request"))
