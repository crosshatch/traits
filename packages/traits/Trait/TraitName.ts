import { Schema as S } from "effect"

import { isKebabCasePattern } from "../util/checks/isKebabCasePattern.ts"

export type TraitName = typeof TraitName.Type
export const TraitName = S.String.check(isKebabCasePattern).pipe(S.brand("traits/Trait/TraitName"))
