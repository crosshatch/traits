import { Schema as S } from "effect"

import { isNonBlankPattern } from "./checks/isNonBlankPattern.ts"

export type Reason = typeof Reason.Type
export const Reason = S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
  .pipe(S.brand("traits/util/Reason"))
  .annotate({
    description:
      "A stated reason for a change, with the background that led to it, for whoever later follows the history."
  })
