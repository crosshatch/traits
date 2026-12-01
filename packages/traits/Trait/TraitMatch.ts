import { Array, Glob, Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitMatchPattern = typeof TraitMatchPattern.Type
export const TraitMatchPattern = S.String.check(isNonBlankPattern, S.isMaxLength(500))
  .pipe(S.brand("traits/TraitMatchPattern"))
  .annotate({
    description:
      "A glob pattern, relative to the workspace root, for files a trait can apply to, such as **/*.{ts,tsx}: * matches within one name, ** across directories, and {a,b} either alternative."
  })

export type TraitMatch = typeof TraitMatch.Type
export const TraitMatch = S.NonEmptyArray(TraitMatchPattern).pipe(S.toCodecArrayFromSingle).annotate({
  description:
    "What a trait can apply to: patterns of which any one is enough. One pattern can be written on its own in place of a list of one."
})

export const match = (match: TraitMatch) => {
  const globs = Array.map(match, (pattern) => Glob.make(pattern, { dot: true }))
  return (path: string) => Array.some(globs, (glob) => Glob.match(glob, path))
}
