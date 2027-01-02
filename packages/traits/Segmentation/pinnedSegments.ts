import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

import * as Database from "../Database/index.ts"
import type { FilePin, Input } from "../schema/index.ts"
import findBoundaries from "./findBoundaries.sql"
import saveBoundaries from "./saveBoundaries.sql"
import * as Segment from "./Segment.ts"
import { SegmentationPolicy } from "./SegmentationPolicy.ts"
import * as SegmentBoundaries from "./SegmentBoundaries.ts"
import { Segmenter } from "./Segmenter.ts"

const Ranges = S.fromJsonString(SegmentBoundaries.SegmentBoundaries)

type Options = { readonly file: FilePin.FilePin; readonly readOnly?: boolean }

/** Cache boundaries on a miss unless a dry run needs to stream segments without writing. */
export const pinnedSegments = Effect.fn("Segmentation.pinnedSegments")(function* (input: Input, options: Options) {
  const pin = Stream.mapEffect((segment: Segment.Segment) =>
    segment.offsets === undefined
      ? Effect.succeed({ segment, pin: options.file })
      : Segment.pin(segment).pipe(Effect.map((pin) => ({ segment, pin })))
  )
  const key = { ...options.file, ...(yield* SegmentationPolicy) }
  const cached = yield* Database.run(findBoundaries, key)
  if (cached !== null) {
    const ranges = pipe(cached.ranges, S.decodeOption(Ranges), Option.getOrUndefined)
    if (ranges !== undefined && SegmentBoundaries.covers(ranges, input.content)) {
      return Stream.fromIterable(ranges).pipe(
        Stream.map((range) => Segment.fromInput(input, range)),
        pin
      )
    }
  }
  const source = (yield* Segmenter).segment(input)
  if (options.readOnly === true) {
    return source.pipe(pin)
  }
  const segments = yield* Stream.runCollect(source)
  if (Array.isArrayNonEmpty(segments)) {
    const ranges = yield* pipe(Array.map(segments, Segment.range), S.encodeEffect(Ranges))
    yield* Database.run(saveBoundaries, { ...key, ranges })
  }
  return Stream.fromIterable(segments).pipe(pin)
}, Stream.unwrap)
