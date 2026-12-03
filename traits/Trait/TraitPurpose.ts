import { Schema as S } from "effect"

import { isNonBlankPattern } from "../_util/checks/isNonBlankPattern.ts"

export type TraitPurpose = typeof TraitPurpose.Type
export const TraitPurpose = S.String.check(isNonBlankPattern, S.isMaxLength(2_000))
  .pipe(S.brand("traits/Trait/TraitPurpose"))
  .annotate({
    description: "What the trait aims to achieve or protect, and why that matters; not additional obligations."
  })
