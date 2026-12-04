import { Array, Glob, Schema as S } from "effect"

import { isNonBlankPattern } from "./checks/isNonBlankPattern.ts"

export type Pattern = typeof Pattern.Type
export const Pattern = S.String.check(isNonBlankPattern, S.isMaxLength(500))
  .pipe(S.brand("traits/util/Pattern"))
  .annotate({
    description:
      "A glob pattern for /-separated paths relative to some directory, such as **/*.{ts,tsx}: * matches within one name, ? one character, [abc] one of a set, ** any number of whole directories, and {a,b} either alternative. Names starting with . are matched like any other, and malformed syntax matches literally."
  })

export type Patterns = typeof Patterns.Type
export const Patterns = S.Union([Pattern, S.NonEmptyArray(Pattern)]).annotate({
  description:
    "Glob patterns that a path matches when it matches any one of them. One pattern can be written on its own in place of a list of one."
})

/** Whether a path, relative to the same directory as the patterns, matches any one of them. */
export const matcher = (patterns: Patterns) => {
  const globs = Array.map(Array.ensure(patterns), (pattern) => Glob.make(pattern, { dot: true }))
  return (path: string) => Array.some(globs, (glob) => Glob.match(glob, path))
}
