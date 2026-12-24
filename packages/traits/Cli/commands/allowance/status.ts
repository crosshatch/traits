import { Console, Effect, Schema as S } from "effect"
import { Command } from "effect/cli"

import { AllowanceStore, Balance } from "../../../Allowance/index.ts"
import * as JsonString from "../../../util/JsonString.ts"

const encodeStatus = JsonString.encode(S.Struct({ currency: S.Literal("USD"), balance: Balance.Balance }))

export const status = Command.make(
  "status",
  {},
  Effect.fnUntraced(function* () {
    const balance = yield* AllowanceStore.status
    yield* encodeStatus({ currency: "USD", balance }).pipe(Effect.flatMap(Console.log))
  })
).pipe(Command.withShortDescription("Print the weekly USD limit and what the last seven days consumed, as JSON."))
