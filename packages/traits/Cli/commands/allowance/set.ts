import { Console, Effect, Option } from "effect"
import { Command, Flag } from "effect/cli"

import { AllowanceError, AllowanceErrorReason } from "../../../Allowance/index.ts"
import { AllowanceStore } from "../../../AllowanceStore/index.ts"
import { UsdLimitFromString, Unlimited } from "../../../schema/Usd.ts"
import { usd } from "../../../util/Usd.ts"
import { unpriced } from "../../Flags.ts"

export const set = Command.make(
  "set",
  {
    unpriced,
    usd: Flag.String("usd").pipe(
      Flag.withSchema(UsdLimitFromString),
      Flag.withDescription(
        "The decision model spending limit in USD for any seven days, such as 2.50. Use 0 to block spending or -1 for no limit."
      ),
      Flag.optional,
      Flag.map(Option.getOrUndefined)
    )
  },
  Effect.fnUntraced(function* ({ usd: limit, unpriced }) {
    const allowance = yield* AllowanceStore
    const current = yield* allowance.status
    if (unpriced !== undefined) {
      yield* allowance.configure(current, unpriced, limit)
      yield* Console.log(
        unpriced === "warn"
          ? "Unpriced policy set to warn. Only known charges count. Actual spending may exceed the limit."
          : "Unpriced policy set to block."
      )
    } else if (limit !== undefined) yield* allowance.set(current.limit, limit)
    else return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.MissingSetting.make({}) })
    if (limit !== undefined)
      yield* Console.log(
        limit === Unlimited
          ? "Weekly allowance set to -1 (unlimited)."
          : `Weekly allowance set to ${usd.format(limit)}.`
      )
  })
).pipe(
  Command.withShortDescription(
    "Save the weekly USD limit or missing-price policy in the main working tree's traits.sqlite."
  )
)
