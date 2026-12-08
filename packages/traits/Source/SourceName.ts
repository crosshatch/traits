import { Schema as S } from "effect"

import { isKebabCasePattern } from "../util/checks/isKebabCasePattern.ts"

export type SourceName = typeof SourceName.Type
export const SourceName = S.String.check(isKebabCasePattern, S.isMaxLength(200))
  .pipe(S.brand("traits/Source/SourceName"))
  .annotate({
    description: "The kebab-case name given to a trait source, starting with a letter, such as effect."
  })

/** The name of the user source, which holds the user-level traits. It exists without being declared. */
export const userSource = SourceName.make("user")
