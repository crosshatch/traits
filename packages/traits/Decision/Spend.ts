import type * as DecisionModel from "effect/ai/DecisionModel"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import { Money, TokenCounts } from "../schema/index.ts"
import * as Format from "../util/Format.ts"

/** What a set of model requests consumed. */
export type Spend = typeof Spend.Type
export const Spend = S.Struct({
  /** Requests answered by the model, excluding rejected requests. */
  requests: S.Natural.annotateKey({ description: "Requests answered by the model, excluding rejected requests." }).pipe(
    S.withConstructorDefault(Effect.succeed(0))
  ),
  /** Input and output tokens the providers reported for those requests. */
  tokens: TokenCounts.TokenCounts.annotateKey({
    description: "Input and output tokens the providers reported for those requests."
  }).pipe(S.withConstructorDefault(Effect.succeed({}))),
  /** US dollars for requests whose provider reported a cost. */
  cost: Money.Usd.annotateKey({ description: "US dollars for requests whose provider reported a cost." }).pipe(
    S.withConstructorDefault(Effect.succeed(0))
  ),
  /** Requests for which the provider omitted the price. */
  unpricedRequests: S.Natural.annotateKey({ description: "Requests for which the provider omitted the price." }).pipe(
    S.withConstructorDefault(Effect.succeed(0))
  )
})

/** What one answered request consumed, as its provider reported it. */
export const fromResponse = Effect.fnUntraced(function* (
  decideSettledResponse: DecisionModel.DecideSettledResponse<{}>
) {
  const reported = decideSettledResponse.metadata.cost
  const cost = reported === undefined ? undefined : yield* Money.reportedCost(reported)
  const tokens = yield* TokenCounts.fromUsage(decideSettledResponse.usage)
  return yield* Spend.makeEffect({
    requests: 1,
    tokens,
    ...(cost === undefined ? { unpricedRequests: 1 } : { cost })
  })
})

export const add = Effect.fnUntraced(function* (a: Spend, b: Spend) {
  const tokens = yield* TokenCounts.add(a.tokens, b.tokens).pipe(Effect.mapError((error) => error.issue))
  const cost = yield* Money.fromNanodollarsEffect(Money.roundNanodollars(a.cost) + Money.roundNanodollars(b.cost))
  return yield* Spend.makeEffect({
    requests: a.requests + b.requests,
    tokens,
    cost,
    unpricedRequests: a.unpricedRequests + b.unpricedRequests
  })
})

export const render = ({ tokens, cost, requests, unpricedRequests }: Spend, verbose = false): string => {
  const price =
    requests > 0 && unpricedRequests === requests
      ? "cost unavailable"
      : `${Money.formatCost(cost)}${unpricedRequests > 0 ? " (partial)" : ""}`
  return verbose ? `${price} · ${Format.count(tokens.input)} tokens in · ${Format.count(tokens.output)} out` : price
}
