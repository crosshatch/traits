import { Console, Effect } from "effect"
import { Command } from "effect/cli"

import { AllowanceStore } from "../../../Allowance/index.ts"
import * as JsonString from "../../../util/JsonString.ts"

export const status = Command.make(
  "status",
  {},
  Effect.fnUntraced(function* () {
    const status = yield* AllowanceStore.status
    yield* JsonString.stringifyUnknownEffect({ currency: "USD", ...status }).pipe(Effect.flatMap(Console.log))
  })
).pipe(Command.withShortDescription("Print the weekly USD limit and what the last seven days consumed, as JSON."))
