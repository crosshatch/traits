import { Schema as S } from "effect"

export const isNotGitOptionPattern = S.isPattern(/^(?!-)/u, {
  message: "Expected a value that does not start with a hyphen, which Git would read as an option."
})
