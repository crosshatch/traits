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
}

export const empty: DecisionSpend = { requests: 0, inputTokens: 0, outputTokens: 0, cost: 0 }

export const add = (a: DecisionSpend, b: DecisionSpend): DecisionSpend => ({
  requests: a.requests + b.requests,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cost: a.cost + b.cost
})
