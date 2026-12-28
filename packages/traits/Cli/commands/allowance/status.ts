import { Console, Effect, pipe, Schema as S } from "effect"
import { Command } from "effect/cli"

import { AllowanceStore, Balance } from "../../../Allowance/index.ts"
import * as JsonString from "../../../util/JsonString.ts"

export const status = Command.make(
  "status",
  {},
  Effect.fnUntraced(function* () {
    const balance = yield* AllowanceStore.status
    yield* pipe(
      { currency: "USD" as const, balance },
      JsonString.encode(S.Struct({ currency: S.Literal("USD"), balance: Balance.Balance })),
      Effect.flatMap(Console.log)
    )
  })
).pipe(Command.withShortDescription("Print the weekly USD limit and what the last seven days consumed, as JSON."))
