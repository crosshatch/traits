import * as Context from "effect/Context"

export class DecisionPolicy extends Context.Reference<{
  /** The most tokens one request may carry, counting its input and every question. */
  readonly maxRequestTokens: number
  /** The most questions one request may carry. */
  readonly maxQuestions: number
}>("traits/Decision/DecisionPolicy", {
  defaultValue: () => ({
    maxRequestTokens: 48_000,
    maxQuestions: 64
  })
}) {}
