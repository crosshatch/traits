import { Schema as S } from "effect"

import { isKebabCasePattern } from "../util/checks/isKebabCasePattern.ts"

export type SourceName = typeof SourceName.Type
export const SourceName = S.String.check(isKebabCasePattern).pipe(S.brand("traits/Source/SourceName"))
