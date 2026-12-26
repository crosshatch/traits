import { Schema as S } from "effect"

import { isNonBlankPattern } from "./checks.ts"

export type Reason = typeof Reason.Type
export const Reason = S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).pipe(S.brand("traits/schema/Reason"))
