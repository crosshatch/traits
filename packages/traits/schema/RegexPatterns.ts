import * as Array from "effect/Array"
import * as Result from "effect/Result"
import * as S from "effect/Schema"

import { isNonBlankPattern } from "./checks.ts"

// Shared expressions must stay free of the stateful global and sticky flags.
const cache = new Map<string, RegExp>()
const compile = (source: string) => cache.getOrInsertComputed(source, (pattern) => new RegExp(pattern, "mu"))

/** A valid regular expression that matches anywhere in some text. */
export type RegexPattern = typeof RegexPattern.Type
export const RegexPattern = S.String.annotate({
  description:
    'A regular expression (JavaScript syntax, Unicode mode) that matches anywhere in some text, such as console\\.log\\( or ^import .* from "effect". It is case-sensitive, and ^ and $ match at the start and end of each line. The dot excludes line breaks, while [\\s\\S] matches any character.'
})
  .check(
    isNonBlankPattern,
    S.isMaxLength(500),
    S.makeFilter((source: string) => Result.isSuccess(Result.try(() => compile(source))), {
      identifier: "ValidRegex",
      title: "Valid regular expression",
      description: "A pattern that compiles as a JavaScript regular expression in Unicode mode.",
      message: "Expected a valid regular expression"
    })
  )
  .pipe(S.brand("traits/schema/RegexPattern"))

/** Regular expressions that text matches when it matches any one of them. */
export type RegexPatterns = typeof RegexPatterns.Type
export const RegexPatterns = S.Union([RegexPattern, S.NonEmptyArray(RegexPattern)]).annotate({
  description:
    "Regular expressions that text matches when it matches any one of them. One pattern can be written on its own in place of a list of one."
})

/** Whether some text matches any one of the patterns. */
export const matcher = (patterns: RegexPatterns) => {
  const expressions = Array.map(Array.ensure(patterns), compile)
  return (text: string) => Array.some(expressions, (expression) => expression.test(text))
}
