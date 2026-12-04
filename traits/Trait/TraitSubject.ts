import { Schema as S } from "effect"

import { isNonBlankPattern } from "../_util/checks/isNonBlankPattern.ts"

export type TraitSubject = typeof TraitSubject.Type
export const TraitSubject = S.String.check(isNonBlankPattern, S.isMaxLength(500))
  .pipe(S.brand("traits/Trait/TraitSubject"))
  .annotate({
    description:
      "Plain-language description of what to match and assess, including circumstances or exceptions that should not match. Omit when the assertion applies without restriction."
  })
