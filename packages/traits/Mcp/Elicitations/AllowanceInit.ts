import { Effect, String } from "effect"

import * as Allowance from "../../Allowance/index.ts"
import * as AllowanceAmount from "./AllowanceAmount.ts"

export const request = AllowanceAmount.request({
  message: String.stripMargin(`
  | Run trait evaluations?
  |
  | Set the weekly token allowance for this checkout. It is saved, and input and output tokens of the last seven days count against it. When it is used up, you can raise it or keep the results so far.
  |
  | Declining pauses prompts for this session. To see the prompt again, ask your agent to resume Traits.
  |
  | Your decision model provider may charge for these requests.
  `),
  title: Allowance.label,
  description: "The tokens, input and output, that evaluations in this checkout may consume in any seven days."
}).pipe(Effect.withSpan("AllowanceInit.request"))
