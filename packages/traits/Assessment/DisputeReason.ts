import { Schema as S } from "effect"

import { isNonBlankPattern } from "../schema/checks.ts"

export const DisputeReason = S.String.check(isNonBlankPattern, S.isMaxLength(2000)).pipe(
  S.brand("traits/Evaluation/DisputeReason")
)
