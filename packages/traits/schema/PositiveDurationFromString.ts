import { Duration, Schema as S } from "effect"

/** A duration longer than zero, written as text such as "10 minutes". */
export const PositiveDurationFromString = S.DurationFromString.check(
  S.makeFilter(Duration.isPositive, { message: "Expected a positive duration." })
)
