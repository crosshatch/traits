import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitReason = typeof TraitReason.Type
export const TraitReason = S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
  .pipe(S.brand("traits/Trait/TraitReason"))
  .annotate({
    description:
      "Why a trait was derived, revised, or retired, with the background that led to it, for whoever later follows its history."
  })
