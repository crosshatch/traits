import { Array, Schema as S, String } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

/** Text that what a trait applies to always contains, written exactly as it appears, such as an identifier, an import path, a decorator, or a class name. It is plain text, not a pattern, and letter case counts. */
export type TraitAnchor = typeof TraitAnchor.Type
export const TraitAnchor = S.String.check(isNonBlankPattern, S.isMaxLength(200))
  .pipe(S.brand("traits/TraitAnchor"))
  .annotate({
    description:
      "Text that what a trait applies to always contains, written exactly as it appears, such as an identifier, an import path, a decorator, or a class name. It is plain text, not a pattern, and letter case counts."
  })

/** What a trait applies to always contains: one anchor, or a list of anchors of which any one is enough. */
export type TraitAnchors = typeof TraitAnchors.Type
export const TraitAnchors = S.Union([TraitAnchor, S.NonEmptyArray(TraitAnchor).check(S.isMaxLength(50))]).annotate({
  description:
    "What a trait applies to always contains: one anchor, or a list of at most 50 anchors of which any one is enough."
})

/** Whether text contains any one of the anchors. */
export const containsAnchor = (anchors: TraitAnchors): ((text: string) => boolean) => {
  const list = Array.ensure(anchors)
  return (text) => Array.some(list, (anchor) => String.includes(anchor)(text))
}
