import { Effect } from "effect"
import type { DecisionModel } from "effect/ai"

import { Spend } from "../Allowance/index.ts"
import { Money } from "../schema/index.ts"
import * as TokenCounts from "./TokenCounts.ts"

/** What one answered request consumed, as its provider reported it. */
export const fromResponse = Effect.fnUntraced(function* ({ usage, metadata }: DecisionModel.DecideSettledResponse<{}>) {
  const cost = yield* Money.reportedCost(metadata.openrouter?.cost)
  const tokens = yield* TokenCounts.make(usage)
  return yield* Spend.Spend.makeEffect({
    requests: 1,
    tokens,
    ...(cost === undefined ? { unpricedRequests: 1 } : { cost })
  })
})
