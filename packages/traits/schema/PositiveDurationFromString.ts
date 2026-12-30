import * as Duration from "effect/Duration"
import * as S from "effect/Schema"

/** A duration longer than zero, written as text such as "10 minutes". */
export const PositiveDurationFromString = S.DurationFromString.check(
  S.makeFilter(Duration.isPositive, {
    identifier: "PositiveDuration",
    title: "Positive duration",
    description: "A duration longer than zero.",
    message: "Expected a positive duration."
  })
)
