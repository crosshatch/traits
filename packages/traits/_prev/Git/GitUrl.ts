import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { isNotGitOptionPattern } from "../util/checks/isNotGitOptionPattern.ts"

export type GitUrl = typeof GitUrl.Type
export const GitUrl = S.String.check(
  isNonBlankPattern,
  isNotGitOptionPattern,
  S.isPattern(/^(?![Hh][Tt][Tt][Pp][Ss]?:\/\/[^/]*@)/u, {
    message: "Expected a repository URL without a username, password, or token in it."
  }),
  S.isMaxLength(2_000)
).pipe(S.brand("traits/Git/GitUrl"))
