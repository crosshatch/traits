/** The largest size up to the length that fits, found by doubling from four times the limit and then bisecting. Assumes that a size fits whenever a larger one does. */
export const largestFitting = ({
  length,
  limit,
  fits
}: {
  readonly length: number
  readonly limit: number
  readonly fits: (size: number) => boolean
}) => {
  let low = 0
  let high = Math.min(length, limit * 4)
  while (high > low && fits(high)) {
    low = high
    high = Math.min(length, high * 2)
  }
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (fits(mid)) {
      low = mid
    } else {
      high = mid
    }
  }
  return low
}
