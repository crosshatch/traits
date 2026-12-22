import { Console, Effect } from "effect"
import { Command } from "effect/cli"

import { AllowanceStore, unpricedWarning } from "../../../Allowance/index.ts"

export const clearUnpriced = Command.make(
  "clear-unpriced",
  {},
  Effect.fnUntraced(function* () {
    const allowance = yield* AllowanceStore.AllowanceStore
    const pending = yield* allowance.pendingUnpriced
    const cleared = yield* pending.clear
    yield* Console.log(
      cleared === 0
        ? "No missing prices to acknowledge."
        : `Acknowledged ${cleared} unpriced ${cleared === 1 ? "request" : "requests"} across worktrees. The policy is unchanged. ${unpricedWarning}`
    )
  })
).pipe(
  Command.withShortDescription(
    "Acknowledge current missing prices once across worktrees. Actual spending may exceed the limit."
  )
)
