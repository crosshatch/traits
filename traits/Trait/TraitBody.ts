import { Schema as S } from "effect"

import { isNonBlankPattern } from "../_util/checks/isNonBlankPattern.ts"

export type TraitBody = typeof TraitBody.Type
export const TraitBody = S.String.check(isNonBlankPattern, S.isMaxLength(1_000_000))
  .pipe(S.brand("traits/Trait/TraitBody"))
  .annotate({
    description:
      "Optional supporting Markdown: guidance, examples, diffs, references, or procedural detail. With an assertion present, it supports interpretation without adding hidden obligations or authority to act."
  })
