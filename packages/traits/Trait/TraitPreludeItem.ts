import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitPreludeItem = typeof TraitPreludeItem.Type
export const TraitPreludeItem = S.String.check(isNonBlankPattern, S.isMaxLength(300))
  .pipe(S.brand("traits/Trait/TraitPreludeItem"))
  .annotate({
    description:
      "One setup instruction for an agent to carry out, in at most 300 characters: what to find or do, not how, and only what the check needs."
  })
