import { Schema as S } from "effect"

export const Position = S.Int.check(S.isGreaterThan(0)).pipe(S.optional)
