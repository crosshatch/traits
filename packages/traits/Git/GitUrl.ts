import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { isNotGitOptionPattern } from "../util/checks/isNotGitOptionPattern.ts"
import { isWithoutCredentialsPattern } from "../util/checks/isWithoutCredentialsPattern.ts"

export type GitUrl = typeof GitUrl.Type
export const GitUrl = S.String.check(
  isNonBlankPattern,
  isNotGitOptionPattern,
  isWithoutCredentialsPattern,
  S.isMaxLength(2_000)
).annotate({
  description:
    "A repository Git can clone, such as https://github.com/crosshatch/traits. It holds no password or token: the host supplies the account."
})
