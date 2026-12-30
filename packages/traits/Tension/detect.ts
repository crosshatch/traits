import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Predicate from "effect/Predicate"
import * as S from "effect/Schema"

import * as Comparison from "../Comparison/index.ts"
import { Tension } from "./Tension.ts"

/** A tension a review said can stay, with the reason it gave. */
export interface DismissedTension {
  readonly tension: Tension
  readonly reason: string
}

/** What a search for tensions found, and how much of it the decision model had to be asked. */
export interface TensionDetection {
  readonly tensions: ReadonlyArray<Tension>
  readonly uncertain: ReadonlyArray<Tension>
  readonly dismissed: ReadonlyArray<DismissedTension>
  readonly counts: Comparison.ComparisonCounts
}

/**
 * Finds the traits that duplicate, contradict or overlap one another, among the comparisons of every trait with every
 * other. Tensions a review dismissed and those the decision model is unsure of are reported apart.
 */
export const detect = Effect.fn("Tension.detect")(function* (options: Comparison.CompareOptions) {
  const { comparisons, counts } = yield* Comparison.compare(options)
  const dismissed: Array<DismissedTension> = []
  const uncertain: Array<Tension> = []
  const tensions: Array<Tension> = []
  for (const {
    first,
    second,
    answer: { relation, probability, dismissed: reason }
  } of comparisons) {
    if (relation === "distinct") {
      continue
    }
    const tension = yield* pipe(
      { first: first.pin.path, second: second.pin.path, relation, probability },
      S.decodeEffect(Tension)
    )
    if (Predicate.isString(reason)) {
      dismissed.push({ tension, reason })
    } else if (probability <= 0.5) {
      uncertain.push(tension)
    } else {
      tensions.push(tension)
    }
  }
  return { tensions, uncertain, dismissed, counts } satisfies TensionDetection
})
