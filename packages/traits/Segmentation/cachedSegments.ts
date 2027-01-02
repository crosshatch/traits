import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

import * as Database from "../Database/index.ts"
import { type Digest, type Input, OffsetRange } from "../schema/index.ts"
import findBoundaries from "./findBoundaries.sql"
import saveBoundaries from "./saveBoundaries.sql"
import * as Segment from "./Segment.ts"
import { SegmentationPolicy } from "./SegmentationPolicy.ts"
import { Segmenter } from "./Segmenter.ts"

type Ranges = typeof Ranges.Type
const Ranges = OffsetRange.OffsetRange.pipe(S.NonEmptyArray, S.fromJsonString)

/** Cache only offsets. Reject gaps, reversed windows and incomplete coverage before reusing them. */
const covers = (ranges: Ranges, length: number) => {
  if (length === 0) {
    return ranges.length === 1 && ranges[0].end === 0
  }
  let end = 0
  for (const range of ranges) {
    if (range.start > end || range.end <= end || range.start === range.end) {
      return false
    }
    end = range.end
  }
  return end === length
}

/** Keep the most recent segmentation per workspace path. Missing or invalid offsets fall back to normal segmentation. */
export const cachedSegments = Effect.fn("Segmentation.cachedSegments")(function* (input: Input, digest: Digest.Digest) {
  const segmenter = yield* Segmenter
  const collect = Effect.suspend(() => segmenter.segment(input).pipe(Stream.runCollect))
  const version = segmenter.cacheVersion
  if (version === undefined) {
    return yield* collect
  }
  const { maxTokens, overlapTokens } = yield* SegmentationPolicy
  const key = { path: input.path, digest, version, maxTokens, overlapTokens }
  const cached = yield* Database.run(findBoundaries, key)
  if (cached !== null) {
    const ranges = pipe(cached.ranges, S.decodeOption(Ranges), Option.getOrUndefined)
    if (ranges !== undefined && covers(ranges, input.content.length)) {
      return Array.map(ranges, (range) => Segment.fromInput(input, range))
    }
  }
  const segments = yield* collect
  if (Array.isArrayNonEmpty(segments)) {
    const ranges = yield* pipe(
      Array.map(segments, Segment.range),
      S.encodeEffect(Ranges),
      Effect.mapError(Database.invalidData)
    )
    yield* Database.run(saveBoundaries, { ...key, ranges })
  }
  return segments
})
