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
