import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

/** A GritQL pattern for code a trait can apply to, such as `useEffect($effect, $dependencies)`. It is written for JavaScript and TypeScript unless its first line names another language, such as language python. A file that lacks the words it needs is left out. With grit, it also finds code by its syntax, so the same words in a comment or a string do not match it. */
export type TraitCodePattern = typeof TraitCodePattern.Type
export const TraitCodePattern = S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
  .pipe(S.brand("traits/TraitCodePattern"))
  .annotate({
    description:
      "A GritQL pattern for code a trait can apply to, such as `useEffect($effect, $dependencies)`. It is written for JavaScript and TypeScript unless its first line names another language, such as language python. A file that lacks the words it needs is left out. With grit, it also finds code by its syntax, so the same words in a comment or a string do not match it."
  })

/** The code a trait can apply to: one GritQL pattern, or a list of them of which any one is enough. */
export type TraitPattern = typeof TraitPattern.Type
export const TraitPattern = S.Union([TraitCodePattern, S.NonEmptyArray(TraitCodePattern)]).annotate({
  description: "The code a trait can apply to: one GritQL pattern, or a list of them of which any one is enough."
})
