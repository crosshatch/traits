import { Record, Schema as S } from "effect"
import type { Decision } from "effect/ai"

import { Probability } from "../schema/index.ts"

/** What each conformance label means, as the decision model is told. */
export const conformanceCriteria = {
  conforming: "The subject is present in the target excerpt and it meets the assertion.",
  deviation: "The target excerpt deviates from the assertion.",
  "not-applicable": "The target excerpt contains no subject governed by the trait."
}

/** Preserve the model's probability for each conformance label. */
export type ConformanceProbabilities = Decision.Answer<
  Decision.Classify<keyof typeof conformanceCriteria>
>["probabilities"]
export const ConformanceProbabilities = S.Struct(
  Record.map(conformanceCriteria, () => Probability)
) satisfies S.Schema<ConformanceProbabilities>
