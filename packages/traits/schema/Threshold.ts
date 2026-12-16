import { Schema as S } from "effect"

export type Threshold = typeof Threshold.Type
export const Threshold = S.Finite.check(S.isBetween({ minimum: 0, maximum: 1 }))
  .pipe(S.brand("traits/schema/Threshold"))
  .annotate({ description: "The minimum probability for applicability or for an assertion to hold." })
