import { Effect, Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { Money, TokenCounts } from "../schema/index.ts"
import * as Format from "../util/Format.ts"
import * as ProviderTokenCounts from "./TokenCounts.ts"

/** What the requests behind a set of decisions consumed. */
export type DecisionSpend = typeof DecisionSpend.Type
export const DecisionSpend = S.Struct({
  /** Requests answered by the model, excluding rejected requests. */
  requests: S.Int.check(S.isGreaterThanOrEqualTo(0)).pipe(S.withConstructorDefault(Effect.succeed(0))),
  tokens: TokenCounts.TokenCounts.pipe(S.withConstructorDefault(Effect.succeed({}))),
  /** US dollars for requests whose provider reported a cost. */
  cost: Money.Usd.pipe(S.withConstructorDefault(Effect.succeed(0))),
  /** Requests for which the provider omitted the price. */
  unpricedRequests: S.Int.check(S.isGreaterThanOrEqualTo(0)).pipe(S.withConstructorDefault(Effect.succeed(0)))
})

export const add = Effect.fnUntraced(function* (a: DecisionSpend, b: DecisionSpend) {
  const tokens = yield* TokenCounts.add(a.tokens, b.tokens)
  const cost = yield* Money.fromNanodollarsEffect(Money.toNanodollars(a.cost) + Money.toNanodollars(b.cost))
  return yield* DecisionSpend.makeEffect({
    requests: a.requests + b.requests,
    tokens,
    cost,
    unpricedRequests: a.unpricedRequests + b.unpricedRequests
  })
})

export const fromResponse = Effect.fnUntraced(function* ({ usage, metadata }: DecisionModel.DecideSettledResponse<{}>) {
  const cost = yield* Money.reportedCost(metadata.openrouter?.cost)
  const tokens = yield* ProviderTokenCounts.make(usage)
  return yield* DecisionSpend.makeEffect({
    requests: 1,
    tokens,
    ...(cost === undefined ? { unpricedRequests: 1 } : { cost })
  })
})

export const render = ({ tokens, cost, requests, unpricedRequests }: DecisionSpend, verbose = false): string => {
  const price =
    requests > 0 && unpricedRequests === requests
      ? "cost unavailable"
      : `${Money.format(cost)}${unpricedRequests > 0 ? " (partial)" : ""}`
  return verbose ? `${price} · ${Format.count(tokens.input)} tokens in · ${Format.count(tokens.output)} out` : price
}
