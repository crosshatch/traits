import * as S from "effect/Schema"

/** A probability, from 0 to 1. */
export type Probability = typeof Probability.Type
export const Probability = S.Finite.check(S.isBetween({ minimum: 0, maximum: 1 }))
  .pipe(S.brand("traits/schema/Probability"))
  .annotate({ identifier: "Probability", description: "A probability, from 0 to 1." })
