import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitSubject = typeof TraitSubject.Type
export const TraitSubject = S.String.check(isNonBlankPattern, S.isMaxLength(500)).pipe(
  S.brand("traits/Trait/TraitSubject")
)
