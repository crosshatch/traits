import { Effect } from "effect"

import { type UsdLimit, Unlimited, fromNanodollarsEffect, toNanodollars } from "../schema/Usd.ts"
import type { DecisionSpend } from "./DecisionSpend.ts"
import { type UnpricedPolicy, unpricedWarning } from "./index.ts"

export interface Settings {
  readonly limit: UsdLimit | undefined
  readonly paused: boolean
  readonly unpriced: UnpricedPolicy
}

export interface Balance extends Settings {
  readonly spend: DecisionSpend
  /** Remaining USD, or -1 when unlimited. */
  readonly available: UsdLimit
  readonly blockedByPrice: boolean
  readonly warning: string | undefined
}

export const make = Effect.fnUntraced(function* (settings: Settings, spend: DecisionSpend, pending: number) {
  const { limit, unpriced } = settings
  const missingPrice = limit !== undefined && limit !== Unlimited && spend.unpricedRequests > 0
  const blockedByPrice = missingPrice && unpriced !== "warn" && pending > 0
  const available =
    limit === Unlimited
      ? Unlimited
      : yield* fromNanodollarsEffect(
          limit === undefined || blockedByPrice ? 0 : Math.max(0, toNanodollars(limit) - toNanodollars(spend.cost))
        )
  return {
    ...settings,
    spend,
    available,
    blockedByPrice,
    warning: missingPrice && !blockedByPrice ? unpricedWarning : undefined
  } satisfies Balance
})
