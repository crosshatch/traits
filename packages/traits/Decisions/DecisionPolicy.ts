import { Context } from "effect"

import { Threshold } from "../schema/Threshold.ts"

export class DecisionPolicy extends Context.Reference<{
  /** The most tokens one request may carry, counting its input and every question. */
  readonly maxRequestTokens: number
  /** The most questions one request may carry. */
  readonly maxQuestions: number
  /** The most segments assessed together in one request before any is assessed alone. */
  readonly maxPackSegments: number
  /** The most tokens of segment text assessed together in one request. */
  readonly maxPackTokens: number
  /** The violation probability at which segments assessed together are each assessed alone. */
  readonly recheckThreshold: Threshold
}>("traits/Decisions/DecisionPolicy", {
  defaultValue: () => ({
    maxRequestTokens: 48_000,
    maxQuestions: 64,
    maxPackSegments: 4,
    maxPackTokens: 12_000,
    recheckThreshold: Threshold.make(0.01)
  })
}) {}
