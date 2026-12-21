import { Effect, Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { NonNegativeInt } from "../schema/NonNegativeInt.ts"
import * as TokensIO from "../schema/TokensIO.ts"
import * as Usd from "../schema/Usd.ts"
import * as Format from "../util/Format.ts"
import { fromProvider } from "./TokensIO.ts"

const requests = NonNegativeInt.pipe(S.withConstructorDefault(Effect.succeed(0)))

/** What the requests behind a set of decisions consumed. */
export type DecisionSpend = typeof DecisionSpend.Type
export const DecisionSpend = S.Struct({
  /** Requests answered by the model, excluding rejected requests. */
  requests,
  tokens: TokensIO.TokensIO.pipe(S.withConstructorDefault(Effect.succeed({}))),
  /** US dollars for requests whose provider reported a cost. */
  cost: Usd.Usd.pipe(S.withConstructorDefault(Effect.succeed(0))),
  /** Requests for which the provider omitted the price. */
  unpricedRequests: requests
})

export const add = Effect.fnUntraced(function* (a: DecisionSpend, b: DecisionSpend) {
  const tokens = yield* TokensIO.add(a.tokens, b.tokens)
  const cost = yield* Usd.fromNanodollarsEffect(Usd.toNanodollars(a.cost) + Usd.toNanodollars(b.cost))
  return yield* DecisionSpend.makeEffect({
    requests: a.requests + b.requests,
    tokens,
    cost,
    unpricedRequests: a.unpricedRequests + b.unpricedRequests
  })
})

export const fromResponse = Effect.fnUntraced(function* ({ usage, metadata }: DecisionModel.DecideSettledResponse<{}>) {
  const cost = yield* Usd.reportedCost(metadata.openrouter?.cost)
  const tokens = yield* fromProvider(usage)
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
      : `${Usd.format(cost)}${unpricedRequests > 0 ? " (partial)" : ""}`
  return verbose ? `${price} · ${Format.count(tokens.input)} tokens in · ${Format.count(tokens.output)} out` : price
}
