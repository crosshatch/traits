import type { DecisionModel } from "effect/ai"

import * as Format from "../util/Format.ts"
import * as Usd from "../util/Usd.ts"

/** What the requests behind a set of decisions consumed. */
export interface DecisionSpend {
  /** How many requests the model answered. A request the provider rejected is not counted. */
  readonly requests: number
  /** The tokens the provider reports having read, counted as 0 for a request that reported none. */
  readonly inputTokens: number
  /** The tokens the provider reports having written, counted as 0 for a request that reported none. */
  readonly outputTokens: number
  /** In US dollars, counting only the requests whose provider reported a cost. */
  readonly cost: number
  /** Requests for which the provider omitted the price. */
  readonly unpricedRequests: number
}

export const empty: DecisionSpend = { requests: 0, inputTokens: 0, outputTokens: 0, cost: 0, unpricedRequests: 0 }

export const add = (a: DecisionSpend, b: DecisionSpend): DecisionSpend => ({
  requests: a.requests + b.requests,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cost: a.cost + b.cost,
  unpricedRequests: a.unpricedRequests + b.unpricedRequests
})

const nanodollars = 1_000_000_000

/** The spend columns of a usage row, or their sums over several rows. */
export interface Usage {
  /** Input tokens reported by the provider. */
  readonly input: number
  /** Output tokens reported by the provider. */
  readonly output: number
  /** Nanodollars. */
  readonly cost: number
  /** Number of requests for which the provider omitted the price. */
  readonly unpriced: number
}

export const fromUsage = (usage: (Usage & { readonly requests: number }) | undefined): DecisionSpend =>
  usage === undefined
    ? empty
    : {
        requests: usage.requests,
        inputTokens: usage.input,
        outputTokens: usage.output,
        cost: usage.cost / nanodollars,
        unpricedRequests: usage.unpriced
      }

export const toUsage = ({ inputTokens, outputTokens, cost, unpricedRequests }: DecisionSpend) =>
  ({
    input: inputTokens,
    output: outputTokens,
    cost: Math.round(cost * nanodollars),
    unpriced: unpricedRequests
  }) satisfies Usage

export const fromResponse = ({ usage, metadata }: DecisionModel.DecideSettledResponse<{}>): DecisionSpend => {
  const cost = metadata.openrouter?.cost
  return {
    requests: 1,
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    cost: cost ?? 0,
    unpricedRequests: cost === undefined ? 1 : 0
  }
}

export const render = (
  { inputTokens, outputTokens, cost, requests, unpricedRequests }: DecisionSpend,
  verbose = false
): string => {
  const price =
    requests > 0 && unpricedRequests === requests
      ? "cost unavailable"
      : `${Usd.format(cost)}${unpricedRequests > 0 ? " (partial)" : ""}`
  const total = inputTokens + outputTokens
  const breakdown = verbose ? ` (${Format.count(inputTokens)} in · ${Format.count(outputTokens)} out)` : ""
  return `${Format.pluralize(total, "token")}${breakdown} · ${price}`
}
