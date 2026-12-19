import { Schema as S } from "effect"

import { isNonBlankPattern } from "./checks.ts"

export type RevisionReason = typeof RevisionReason.Type
export const RevisionReason = S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
