import { Effect, Schema as S } from "effect"

import { Money } from "../schema/index.ts"
import { Spend } from "./Spend.ts"

const unpricedWarning =
  "Some provider prices are missing. Only known costs count toward the weekly USD limit. Actual charges may exceed it."

/** The state of the weekly allowance: its limit, what is spent and left, and whether spending is paused. */
export type Balance = typeof Balance.Type
export const Balance = S.Struct({
  limit: Money.UsdLimit.pipe(S.UndefinedOr),
  paused: S.Boolean,
  spend: Spend,
  /** Remaining USD, or -1 when unlimited. */
  available: Money.UsdLimit,
  warning: S.String.pipe(S.UndefinedOr)
})

export const make = Effect.fnUntraced(function* ({
  limit,
  paused,
  spend
}: {
  readonly limit: Money.UsdLimit | undefined
  readonly paused: boolean
  readonly spend: Spend
}) {
  const available =
    limit === Money.Unlimited
      ? Money.Unlimited
      : yield* Money.fromNanodollarsEffect(
          limit === undefined ? 0 : Math.max(0, Money.toNanodollars(limit) - Money.toNanodollars(spend.cost))
        )
  return {
    limit,
    paused,
    spend,
    available,
    warning:
      limit !== undefined && limit !== Money.Unlimited && spend.unpricedRequests > 0 ? unpricedWarning : undefined
  } satisfies Balance
})
