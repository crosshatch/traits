import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import * as Allowance from "../../../Allowance/index.ts"
import * as AllowanceStore from "../../../AllowanceStore/index.ts"
import * as JsonString from "../../../util/JsonString.ts"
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
    const allowance = yield* AllowanceStore.AllowanceStore
    yield* allowance.status.pipe(Effect.flatMap(JsonString.stringifyUnknownEffect), Effect.flatMap(Console.log))
  })
).pipe(Command.withShortDescription("Save a new weekly limit in the main working tree's traits.sqlite."))
