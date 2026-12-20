import { Console, Effect } from "effect"
import { Command } from "effect/cli"

import * as AllowanceStore from "../../../AllowanceStore/index.ts"
import * as JsonString from "../../../util/JsonString.ts"

export const status = Command.make(
  "status",
  {},
  Effect.fnUntraced(function* () {
    const allowance = yield* AllowanceStore.AllowanceStore
    yield* allowance.status.pipe(Effect.flatMap(JsonString.stringifyUnknownEffect), Effect.flatMap(Console.log))
  })
).pipe(Command.withShortDescription("Print the weekly limit and what the last seven days consumed, as JSON."))
