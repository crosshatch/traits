import { Match, Schema as S } from "effect"

import { Probability } from "./Probability.ts"

export type Threshold = typeof Threshold.Type
export const Threshold = S.Tuple([Probability, Probability])
  .annotate({ description: "The lower and upper cutoffs between which a score is inconclusive." })
  .check(
    S.makeFilter(([lower, upper]) => lower <= upper, {
      message: "The lower cutoff must not exceed the upper cutoff."
    })
  )

export const defaultThreshold = Threshold.make([Probability.make(0.45), Probability.make(0.55)])
export const equivalent = S.toEquivalence(Threshold)

// Allow for rounding in both the sum and division, e.g. 0.06 / (0.06 + 0.54) at 0.1.
const below = (score: Probability, cutoff: Probability) => cutoff - score > 2 * Number.EPSILON * cutoff

/** Both decisions use the same half-open interval. Equal cutoffs disable it. */
export const classify = ([lower, upper]: Threshold, score: Probability) =>
  Match.value(score).pipe(
    Match.when(
      (value) => below(value, lower),
      () => "below" as const
    ),
    Match.when(
      (value) => below(value, upper),
      () => "inconclusive" as const
    ),
    Match.orElse(() => "above" as const)
  )
