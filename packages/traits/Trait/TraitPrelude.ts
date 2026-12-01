import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitPreludeStep = typeof TraitPreludeStep.Type
export const TraitPreludeStep = S.String.check(isNonBlankPattern, S.isMaxLength(300)).pipe(
  S.brand("traits/Trait/TraitPreludeStep")
)

export type TraitPrelude = typeof TraitPrelude.Type
export const TraitPrelude = S.NonEmptyArray(TraitPreludeStep)
