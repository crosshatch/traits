import { Schema as S } from "effect"

import { isNonBlankPattern } from "./checks.ts"

/** A nonblank explanation of at most 2,000 characters. */
export type Reason = typeof Reason.Type
export const Reason = S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).pipe(S.brand("traits/schema/Reason"))
