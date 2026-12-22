import { Effect } from "effect"

import { Money } from "../schema/index.ts"
import { AllowanceErrorReason } from "./AllowanceError.ts"
import type { DecisionSpend } from "./DecisionSpend.ts"
import { type UnpricedPolicy, unpricedWarning } from "./UnpricedPolicy.ts"

export interface Settings {
  readonly limit: Money.UsdLimit | undefined
  readonly paused: boolean
  readonly unpriced: UnpricedPolicy
}

export interface Balance extends Settings {
  readonly spend: DecisionSpend
  /** Remaining USD, or -1 when unlimited. */
  readonly available: Money.UsdLimit
  readonly blockedByPrice: boolean
  readonly warning: string | undefined
}

/** Why spending cannot proceed, or undefined when it can. */
export const blocked = ({ available, blockedByPrice }: Balance) => {
  if (available !== 0) return undefined
  return blockedByPrice ? AllowanceErrorReason.cases.Unpriced.make({}) : AllowanceErrorReason.cases.Exhausted.make({})
}

export const make = Effect.fnUntraced(function* ({
  settings,
  spend,
  pending
}: {
  readonly settings: Settings
  readonly spend: DecisionSpend
  readonly pending: number
}) {
  const { limit, unpriced } = settings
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
    ...settings,
    spend,
    available,
    blockedByPrice,
    warning: missingPrice && !blockedByPrice ? unpricedWarning : undefined
  } satisfies Balance
})
