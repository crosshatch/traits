import { pipe } from "effect"
import * as Array from "effect/Array"
import * as Function from "effect/Function"
import * as Glob from "effect/Glob"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { isNonBlankPattern } from "./checks.ts"

/** A glob pattern for /-separated paths relative to some directory. */
export type GlobPattern = typeof GlobPattern.Type
export const GlobPattern = S.String.check(isNonBlankPattern, S.isMaxLength(500))
  .pipe(S.brand("traits/schema/GlobPattern"))
  .annotate({
    identifier: "GlobPattern",
    description:
      "A glob pattern for /-separated paths relative to some directory, such as **/*.{ts,tsx}: * matches within one name, ? one character, [abc] one of a set, ** any number of whole directories, and {a,b} either alternative. A pattern ending in / matches everything under that directory. Names starting with . are matched like any other, and malformed syntax matches literally."
  })

/** Glob patterns that a path matches when it matches any one of them. */
export type GlobPatterns = typeof GlobPatterns.Type
export const GlobPatterns = S.Union([GlobPattern, S.NonEmptyArray(GlobPattern)]).annotate({
  description:
    "Glob patterns that a path matches when it matches any one of them. One pattern can be written on its own in place of a list of one."
})

const cache = new Map<GlobPattern, Glob.Glob>()

/** Whether a path, relative to the same directory as the patterns, matches any one of them. */
export const matcher = (patterns: GlobPatterns) => {
  const globs = Array.map(Array.ensure(patterns), (pattern) =>
    cache.getOrInsertComputed(pattern, (source) =>
      Glob.make(String.endsWith(source, "/") ? `${source}**` : source, { dot: true })
    )
  )
  return (path: string) => Array.some(globs, (glob) => Glob.match(glob, path))
}

/** Whether a path, or a directory above it, matches any one of the patterns. No patterns cover nothing. */
export const covering = (patterns: ReadonlyArray<GlobPattern>) => {
  if (!Array.isReadonlyArrayNonEmpty(patterns)) {
    return Function.constFalse
  }
  const matches = matcher(patterns)
  return (path: string) => {
    const names = pipe(path, String.split("/"))
    return Array.some(names, (_, index) => matches(pipe(names, Array.take(index + 1), Array.join("/"))))
  }
}
