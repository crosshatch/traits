import { Effect, Schema as S } from "effect"

export const NonNegativeInt = S.Int.check(S.isGreaterThanOrEqualTo(0))

export const NonNegativeIntDefaultZero = NonNegativeInt.pipe(S.withConstructorDefault(Effect.succeed(0)))
