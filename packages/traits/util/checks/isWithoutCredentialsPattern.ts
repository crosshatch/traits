import { Schema as S } from "effect"

export const isWithoutCredentialsPattern = S.isPattern(/^(?!https?:\/\/[^/]*@)/iu, {
  message: "Expected a repository URL without a username, password, or token in it."
})
