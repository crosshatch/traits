import { Schema as S } from "effect"

import { isNonBlankPattern } from "./checks/isNonBlankPattern.ts"

export type RelativePath = typeof RelativePath.Type
export const RelativePath = S.String.check(
  isNonBlankPattern,
  S.isPattern(/^(?!\/)(?!(?:.*\/)?\.\.(?:\/|$))[^\\]+$/u, {
    message: "Expected a relative path without .. segments or backslashes."
  }),
  S.isMaxLength(2_000)
).pipe(S.brand("traits/util/RelativePath"))
