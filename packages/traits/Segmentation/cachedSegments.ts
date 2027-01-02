import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

import { GitRoot } from "../Git/index.ts"
import { Digest, type Input, OffsetRange } from "../schema/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as Segment from "./Segment.ts"
import { SegmentationPolicy } from "./SegmentationPolicy.ts"
import { Segmenter } from "./Segmenter.ts"

const Entry = S.fromJsonString(
  S.Struct({
    digest: Digest.Digest,
    ranges: S.NonEmptyArray(OffsetRange.OffsetRange)
  })
)

/** Cache only offsets. Reject gaps, reversed windows and incomplete coverage before reusing them. */
const covers = (ranges: typeof Entry.Type.ranges, length: number) => {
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

/** Keep the most recent segmentation per workspace path. Cache failures fall back to normal segmentation. */
export const cachedSegments = Effect.fn("Segmentation.cachedSegments")(function* (input: Input, digest: Digest.Digest) {
  const segmenter = yield* Segmenter
  const collect = Effect.suspend(() => segmenter.segment(input).pipe(Stream.runCollect))
  const directories = yield* Effect.serviceOption(UserDirectories.UserDirectories).pipe(
    Effect.map(Option.getOrUndefined)
  )
  if (segmenter.cacheVersion === undefined || directories === undefined) {
    return yield* collect
  }
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { maxTokens, overlapTokens } = yield* SegmentationPolicy
  const directory = yield* directories.cache("traits").pipe(Effect.option, Effect.map(Option.getOrUndefined))
  if (directory === undefined) {
    return yield* collect
  }
  const { root } = yield* GitRoot
  const key = yield* pipe(path.join(root, input.path), Digest.fromJson(S.String))
  const folder = path.join(directory, "segments", `${segmenter.cacheVersion}-${maxTokens}-${overlapTokens}`)
  const file = path.join(folder, key)
  const cached = yield* fs
    .readFileString(file)
    .pipe(Effect.flatMap(S.decodeEffect(Entry)), Effect.option, Effect.map(Option.getOrUndefined))
  if (cached !== undefined && cached.digest === digest && covers(cached.ranges, input.content.length)) {
    return Array.map(cached.ranges, (range) => Segment.fromInput(input, range))
  }
  const segments = yield* collect
  if (Array.isArrayNonEmpty(segments)) {
    yield* pipe(
      { digest, ranges: Array.map(segments, Segment.range) },
      S.encodeEffect(Entry),
      Effect.tap(() => fs.makeDirectory(folder, { recursive: true })),
      Effect.flatMap(AtomicFile.write(file)),
      Effect.ignore
    )
  }
  return segments
})
