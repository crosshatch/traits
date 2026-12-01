import { Array, Glob, Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitMatchPattern = typeof TraitMatchPattern.Type
export const TraitMatchPattern = S.String.check(isNonBlankPattern, S.isMaxLength(500)).pipe(
  S.brand("traits/Trait/TraitMatchPattern")
)

export type TraitMatch = typeof TraitMatch.Type
export const TraitMatch = S.NonEmptyArray(TraitMatchPattern)

export const match = (match: TraitMatch) => {
  const globs = Array.map(match, (pattern) => Glob.make(pattern, { dot: true }))
  return (path: string) => Array.some(globs, (glob) => Glob.match(glob, path))
}
