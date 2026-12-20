import { Schema as S } from "effect"

import { isNonBlankPattern } from "../schema/checks.ts"

export const DismissalReason = S.String.check(isNonBlankPattern, S.isMaxLength(2000)).pipe(
  S.brand("traits/Evaluation/DismissalReason")
)
