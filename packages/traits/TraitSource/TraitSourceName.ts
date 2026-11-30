import { Schema as S } from "effect"

import { isKebabCasePattern } from "../util/checks/isKebabCasePattern.ts"

export type TraitSourceName = typeof TraitSourceName.Type
export const TraitSourceName = S.String.check(isKebabCasePattern, S.isMaxLength(200))
  .pipe(S.brand("traits/TraitSourceName"))
  .annotate({
    description: "The kebab-case name a profile gives a trait source, starting with a letter, such as effect."
  })
