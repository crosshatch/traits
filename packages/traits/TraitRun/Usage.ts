import { Array, Function, Predicate, Record, Schema as S } from "effect"

import type { ProbabilityResponse } from "./ProbabilityResponse.ts"

/** What the model was asked and what that used, and the answers that needed nothing. */
export type Usage = typeof Usage.Type
export const Usage = S.Struct({
  /** Requests made of the model. */
  requests: S.Int.annotateKey({ description: "Requests made of the model." }),
  /** Tokens sent to the model. */
  inputTokens: S.Finite.annotateKey({ description: "Tokens sent to the model." }),
  /** Tokens the model produced. */
  outputTokens: S.Finite.annotateKey({ description: "Tokens the model produced." }),
  /** What the provider reported the requests to have cost, and the agent its prelude tasks, in US dollars; omitted when neither reported a cost. */
  cost: S.Finite.annotateKey({
    description:
      "What the provider reported the requests to have cost, and the agent its prelude tasks, in US dollars; omitted when neither reported a cost."
  }).pipe(S.optionalKey),
  /** What the provider reported the requests to have cost, in US dollars; omitted when it reported no cost. */
  decisionCost: S.Finite.annotateKey({
    description:
      "What the provider reported the requests to have cost, in US dollars; omitted when it reported no cost."
  }).pipe(S.optionalKey),
  /** What the prelude tasks cost, reported by the agent or priced from their tokens, in US dollars; omitted when no task was priced. */
  preludeCost: S.Finite.annotateKey({
    description:
      "What the prelude tasks cost, reported by the agent or priced from their tokens, in US dollars; omitted when no task was priced."
  }).pipe(S.optionalKey),
  /** Tasks that the agent that carries out traits' preludes carried out. */
  preludeTasks: S.Int.annotateKey({
    description: "Tasks that the agent that carries out traits' preludes carried out."
  }),
  /** How what the prelude tasks cost is known, by how many tasks: reported by the agent, priced from the tokens they used, or unpriced; omitted when no task was carried out. */
  preludeCosts: S.Struct({ reported: S.Int, priced: S.Int, unpriced: S.Int })
    .annotateKey({
      description:
        "How what the prelude tasks cost is known, by how many tasks: reported by the agent, priced from the tokens they used, or unpriced; omitted when no task was carried out."
    })
    .pipe(S.optionalKey),
  /** Answers taken from earlier runs instead of asking the model again, which used no tokens. */
  remembered: S.Int.annotateKey({
    description: "Answers taken from earlier runs instead of asking the model again, which used no tokens."
  })
}).annotate({ description: "What the model was asked and what that used, and the answers that needed nothing." })

/** The usage of a run that asked nothing and remembered nothing. */
export const noUsage: Usage = { requests: 0, inputTokens: 0, outputTokens: 0, preludeTasks: 0, remembered: 0 }

/** The sum of two amounts that may each be unknown, under the key given; nothing when both are unknown. */
const sum = (key: "cost" | "decisionCost" | "preludeCost", a: number | undefined, b: number | undefined) =>
  a === undefined && b === undefined ? {} : { [key]: (a ?? 0) + (b ?? 0) }

/** The usage of two parts of a run together. */
export const addUsage: {
  (b: Usage): (a: Usage) => Usage
  (a: Usage, b: Usage): Usage
} = Function.dual(2, (a: Usage, b: Usage): Usage => ({
  requests: a.requests + b.requests,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  ...sum("cost", a.cost, b.cost),
  ...sum("decisionCost", a.decisionCost, b.decisionCost),
  ...sum("preludeCost", a.preludeCost, b.preludeCost),
  preludeTasks: a.preludeTasks + b.preludeTasks,
  ...(a.preludeCosts === undefined
    ? b.preludeCosts === undefined
      ? {}
      : { preludeCosts: b.preludeCosts }
    : b.preludeCosts === undefined
      ? { preludeCosts: a.preludeCosts }
      : {
          preludeCosts: {
            reported: a.preludeCosts.reported + b.preludeCosts.reported,
            priced: a.preludeCosts.priced + b.preludeCosts.priced,
            unpriced: a.preludeCosts.unpriced + b.preludeCosts.unpriced
          }
        }),
  remembered: a.remembered + b.remembered
}))

/** What the provider says a request cost, when it says: a provider reports a cost among the details it returns of its response. */
const costOf = (metadata: Readonly<Record<string, unknown>>): number | undefined => {
  const costs = Array.flatMap(Record.values(metadata), (details) =>
    Predicate.isObject(details) && Predicate.isNumber(details["cost"]) ? [details["cost"]] : []
  )
  return Array.isReadonlyArrayNonEmpty(costs) ? Array.reduce(costs, 0, (total, cost) => total + cost) : undefined
}

/** What one request used, as its response reports it. */
export const fromResponse = (response: ProbabilityResponse): Usage => {
  const cost = costOf(response.metadata)
  return {
    requests: 1,
    inputTokens: response.usage.inputTokens ?? 0,
    outputTokens: response.usage.outputTokens ?? 0,
    ...(cost === undefined ? {} : { cost, decisionCost: cost }),
    preludeTasks: 0,
    remembered: 0
  }
}
