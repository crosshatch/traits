import * as Effect from "effect/Effect"

/** The largest size up to the length that fits, found by doubling from four times the limit and then bisecting. Assumes that a size fits whenever a larger one does. */
export const largestFitting = Effect.fnUntraced(function* <E, R>({
  length,
  limit,
  fits
}: {
  readonly length: number
  readonly limit: number
  readonly fits: (size: number) => Effect.Effect<boolean, E, R>
}) {
  let low = 0
  let high = Math.min(length, limit * 4)
  while (high > low && (yield* fits(high))) {
    low = high
    high = Math.min(length, high * 2)
  }
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (yield* fits(mid)) {
      low = mid
    } else {
      high = mid
    }
  }
  return low
})
