import { Array, Schema as S } from "effect"

import { isNonBlankPattern } from "./checks/isNonBlankPattern.ts"

const flags = "mu"

const compiles = (source: string) => {
  try {
    return new RegExp(source, flags) instanceof RegExp
  } catch {
    return false
  }
}

export type ContentPattern = typeof ContentPattern.Type
export const ContentPattern = S.String.check(
  isNonBlankPattern,
  S.isMaxLength(500),
  S.makeFilter(compiles, { message: "Expected a valid regular expression" })
)
  .pipe(S.brand("traits/util/ContentPattern"))
  .annotate({
    description:
      'A regular expression (JavaScript syntax, Unicode mode) that matches anywhere in some text, such as console\\.log\\( or ^import .* from "effect". It is case-sensitive, and ^ and $ match at the start and end of each line; . does not match a line break, so use [\\s\\S] to span lines.'
  })

export type ContentPatterns = typeof ContentPatterns.Type
export const ContentPatterns = S.Union([ContentPattern, S.NonEmptyArray(ContentPattern)]).annotate({
  description:
    "Regular expressions that text matches when it matches any one of them. One pattern can be written on its own in place of a list of one."
})

/** Whether some text matches any one of the patterns. */
export const contentMatcher = (patterns: ContentPatterns) => {
  const expressions = Array.map(Array.ensure(patterns), (pattern) => new RegExp(pattern, flags))
  return (text: string) => Array.some(expressions, (expression) => expression.test(text))
}
