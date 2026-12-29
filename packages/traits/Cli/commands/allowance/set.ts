import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import { AllowanceStore } from "../../../Allowance/index.ts"
import { Money } from "../../../schema/index.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"

export const set = Command.make(
  "set",
  {
    usd: Flag.String("usd").pipe(
      Flag.withSchema(Money.UsdLimitFromString),
      Flag.withDescription(
        "The decision model spending limit in USD for any seven days, such as 2.50. Use 0 to block spending or -1 for no limit."
      )
    )
  },
  Effect.fnUntraced(function* ({ usd }) {
    const { limit } = yield* AllowanceStore.status
    yield* AllowanceStore.set(limit, usd)
    yield* usd === Money.Unlimited
      ? AllowanceSetup.warnUnlimited
      : Console.log(`Weekly allowance set to ${Money.format(usd)}.`)
  })
).pipe(Command.withShortDescription("Save the weekly USD limit in the main working tree's traits.sqlite."))
