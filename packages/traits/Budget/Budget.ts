import { Schema as S } from "effect"

export type Budget = typeof Budget.Type
export const Budget = S.Finite.check(S.isGreaterThan(0)).annotate({
  description: "A spend, in US dollars, after which the model is asked nothing more."
})
