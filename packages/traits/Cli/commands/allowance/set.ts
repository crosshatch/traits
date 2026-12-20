import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import * as Allowance from "../../../Allowance/index.ts"
import * as Format from "../../../util/Format.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"

export const set = Command.make(
  "set",
  {
    tokens: Flag.String("tokens").pipe(
      Flag.withSchema(Allowance.AllowanceLimitFromString),
      Flag.withDescription("The tokens the decision model may consume in any seven days, such as 500k or 2m.")
    )
  },
  Effect.fnUntraced(function* ({ tokens }) {
    yield* AllowanceSetup.ensure(tokens)
    yield* Console.log(`Weekly allowance set to ${Format.pluralize(tokens, "token")}.`)
  })
).pipe(Command.withShortDescription("Save a new weekly limit in the main working tree's traits.sqlite."))
