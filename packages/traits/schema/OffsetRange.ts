import { Schema as S } from "effect"

import { Offset } from "./Offset.ts"

/** A half-open source range, suitable for content.slice(start, end). */
export type OffsetRange = typeof OffsetRange.Type
export const OffsetRange = S.Struct({
  start: Offset,
  end: Offset
})
  .annotate({ description: "A half-open range of zero-based UTF-16 code unit offsets." })
  .check(S.makeFilter(({ start, end }) => start <= end, { message: "The end offset must be at or after the start." }))

/** Whether a value is a valid range. */
export const is = S.is(OffsetRange)

/** Undefined when the bounds form no valid range. */
export const fromBounds = (start: number, end: number): OffsetRange | undefined => {
  const offsets = { start, end }
  return is(offsets) ? offsets : undefined
}

/** Whether the second range lies wholly within the first. */
export const contains = (outer: OffsetRange, inner: OffsetRange) => outer.start <= inner.start && inner.end <= outer.end

/** Whether the ranges share at least one offset. */
export const overlaps = (first: OffsetRange, second: OffsetRange) =>
  Math.max(first.start, second.start) < Math.min(first.end, second.end)
