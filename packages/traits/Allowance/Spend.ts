import { Effect, Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"
import * as VariantSchema from "effect/schema/VariantSchema"

import { Money, TokenCounts } from "../schema/index.ts"
import * as Format from "../util/Format.ts"

const V = VariantSchema.make({ variants: ["spend", "stored"], defaultVariant: "spend" })

const Definition = V.Struct({
  /** Requests answered by the model, excluding rejected requests. */
  requests: S.Natural.annotateKey({ description: "Requests answered by the model, excluding rejected requests." }).pipe(
    S.withConstructorDefault(Effect.succeed(0))
  ),
  /** Input and output tokens the providers reported for those requests. */
  tokens: TokenCounts.TokenCounts.annotateKey({
    description: "Input and output tokens the providers reported for those requests."
  }).pipe(S.withConstructorDefault(Effect.succeed({}))),
  /** US dollars for requests whose provider reported a cost. */
  cost: V.Field({
    spend: Money.Usd.annotateKey({ description: "US dollars for requests whose provider reported a cost." }).pipe(
      S.withConstructorDefault(Effect.succeed(0))
    ),
    stored: Money.UsdFromNanodollars.annotateKey({
      description: "US dollars for requests whose provider reported a cost."
    })
  }),
  /** Requests for which the provider omitted the price. */
  unpricedRequests: S.Natural.annotateKey({ description: "Requests for which the provider omitted the price." }).pipe(
    S.withConstructorDefault(Effect.succeed(0))
  )
})

/** What a set of model requests consumed. */
export type Spend = typeof Spend.Type
export const Spend = V.extract(Definition, "spend")

/** A spend as SQLite totals it, with its cost in nanodollars. */
export const StoredSpend = V.extract(Definition, "stored")

/** What one answered request consumed, as its provider reported it. */
export const fromResponse = Effect.fnUntraced(function* (
  decideSettledResponse: DecisionModel.DecideSettledResponse<{}>
) {
  const cost = yield* Money.reportedCost(decideSettledResponse.metadata.cost)
  const tokens = yield* TokenCounts.fromUsage(decideSettledResponse.usage)
  return yield* Spend.makeEffect({
    requests: 1,
    tokens,
    ...(cost === undefined ? { unpricedRequests: 1 } : { cost })
  })
})

export const add = Effect.fnUntraced(function* (a: Spend, b: Spend) {
  const tokens = yield* TokenCounts.add(a.tokens, b.tokens)
  const cost = yield* Money.fromNanodollarsEffect(Money.toNanodollars(a.cost) + Money.toNanodollars(b.cost))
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
