import { Schema as S } from "effect"

import { isNonBlankPattern } from "../_util/checks/isNonBlankPattern.ts"

export type TraitAssertion = typeof TraitAssertion.Type
export const TraitAssertion = S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
  .pipe(S.brand("traits/Trait/TraitAssertion"))
  .annotate({
    description:
      "What should be true about each matched subject: the authoritative, standalone assessment criterion. Omit only when the body fully expresses the criterion."
  })
