import { Schema as S } from "effect"

export const NonNegativeInt = S.Int.check(S.isGreaterThanOrEqualTo(0))
