import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitAssertion = typeof TraitAssertion.Type
export const TraitAssertion = S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
  .pipe(S.brand("traits/Trait/TraitAssertion"))
  .annotate({
    description: "The assertion to assess against the subject."
  })
