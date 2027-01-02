import * as S from "effect/Schema"
import * as String from "effect/String"

import { OffsetRange } from "../schema/index.ts"
import { splitsPair } from "../util/splitsPair.ts"

/** The source ranges of a file's segments, in order. */
export type SegmentBoundaries = typeof SegmentBoundaries.Type
export const SegmentBoundaries = S.NonEmptyArray(OffsetRange.OffsetRange)

/** Windows can overlap, but both bounds must advance and together cover the file. */
export const covers = (ranges: SegmentBoundaries, content: string) => {
  if (String.isEmpty(content)) {
    return ranges.length === 1 && ranges[0].end === 0
  }
  let start = -1
  let end = 0
  for (const range of ranges) {
    if (
      range.start <= start ||
      range.start > end ||
      range.end <= end ||
      splitsPair(content, range.start) ||
      splitsPair(content, range.end)
    ) {
      return false
    }
    start = range.start
    end = range.end
  }
  return end === content.length
}
