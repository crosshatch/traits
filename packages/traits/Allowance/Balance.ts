import { Effect, Schema as S } from "effect"

import { Money } from "../schema/index.ts"
import { AllowanceErrorReason } from "./AllowanceError.ts"
import { Spend } from "./Spend.ts"
import { UnpricedPolicy, unpricedWarning } from "./UnpricedPolicy.ts"

/** The state of the weekly allowance: its limit, what is spent and left, and whether spending is paused or blocked. */
export type Balance = typeof Balance.Type
export const Balance = S.Struct({
  limit: Money.UsdLimit.pipe(S.UndefinedOr),
  paused: S.Boolean,
  unpriced: UnpricedPolicy,
  spend: Spend,
  /** Remaining USD, or -1 when unlimited. */
  available: Money.UsdLimit,
  blockedByPrice: S.Boolean,
  warning: S.String.pipe(S.UndefinedOr)
})

/** Why spending cannot proceed, or undefined when it can. */
export const blocked = (balance: Balance) => {
  if (balance.available !== 0) {
    return undefined
  }
  return balance.blockedByPrice
    ? AllowanceErrorReason.cases.Unpriced.make({})
    : AllowanceErrorReason.cases.Exhausted.make({})
}

export const make = Effect.fnUntraced(function* ({
  limit,
  paused,
  unpriced,
  spend,
  pending
}: {
  readonly limit: Money.UsdLimit | undefined
  readonly paused: boolean
  readonly unpriced: UnpricedPolicy
  readonly spend: Spend
  readonly pending: number
}) {
  const missingPrice = limit !== undefined && limit !== Money.Unlimited && spend.unpricedRequests > 0
  const blockedByPrice = missingPrice && unpriced !== "warn" && pending > 0
  const available =
    limit === Money.Unlimited
      ? Money.Unlimited
      : yield* Money.fromNanodollarsEffect(
          limit === undefined || blockedByPrice
            ? 0
            : Math.max(0, Money.toNanodollars(limit) - Money.toNanodollars(spend.cost))
        )
  return {
    limit,
    paused,
    unpriced,
    spend,
    available,
    blockedByPrice,
    warning: missingPrice && !blockedByPrice ? unpricedWarning : undefined
  } satisfies Balance
})
