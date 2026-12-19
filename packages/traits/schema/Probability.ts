import { Effect, Number, Schema as S } from "effect"

/** A probability, from 0 to 1. */
export type Probability = typeof Probability.Type
export const Probability = S.Finite.check(S.isBetween({ minimum: 0, maximum: 1 }))
  .pipe(S.brand("traits/schema/Probability"))
  .annotate({
    description: "A probability, from 0 to 1."
  })

/** The probability nearest to the number: 0 for anything below 0, and 1 for anything above 1. Fails when the number is not finite. */
export const clamp = (value: number) =>
  S.Finite.makeEffect(value).pipe(
    Effect.flatMap((finite) => Probability.makeEffect(Number.clamp(finite, { minimum: 0, maximum: 1 })))
  )
