import { Schema as S } from "effect"

import { isKebabCasePattern } from "../_util/checks/isKebabCasePattern.ts"

export type TraitName = typeof TraitName.Type
export const TraitName = S.String.check(isKebabCasePattern, S.isPattern(/^(?!trait-)/), S.isMaxLength(80))
  .pipe(S.brand("traits/Trait/TraitName"))
  .annotate({
    description:
      "The unique trait identity: a descriptive kebab-case name without a redundant trait- prefix, also used as its Markdown filename stem."
  })
