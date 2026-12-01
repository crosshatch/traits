import { Schema as S } from "effect"

import { isKebabCasePattern } from "../util/checks/isKebabCasePattern.ts"

export type SourceName = typeof SourceName.Type
export const SourceName = S.String.check(isKebabCasePattern, S.isMaxLength(200))
  .pipe(S.brand("traits/SourceName"))
  .annotate({
    description: "The kebab-case name a profile gives a trait source, starting with a letter, such as effect."
  })
