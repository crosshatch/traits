import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitBody = typeof TraitBody.Type
export const TraitBody = S.String.check(isNonBlankPattern, S.isMaxLength(1_000_000))
  .pipe(S.brand("traits/Trait/TraitBody"))
  .annotate({
    description: "Arbitrary relevant context in the trait's Markdown body."
  })
