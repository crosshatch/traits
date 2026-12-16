import { Schema as S } from "effect"

export const isKebabCasePattern = S.isPattern(/^(?=.{1,200}$)[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u, {
  message:
    "Expected a kebab-case identifier of at most 200 characters: lowercase letters and digits in hyphen-separated parts, starting with a letter."
})

export const isNonBlankPattern = S.isPattern(/\S/u, {
  message: "Expected text with at least one character that is not whitespace."
})
