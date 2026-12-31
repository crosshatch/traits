import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"
import * as String from "effect/String"

import * as Segment from "../Segmentation/Segment.ts"
import { SegmentationPolicy } from "../Segmentation/SegmentationPolicy.ts"
import * as SegmentStream from "../Segmentation/SegmentStream/SegmentStream.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"

describe("segment stream windowing", () => {
  it.effect("honors exact fallback overlap and stops measuring after the first requested window", () =>
    Effect.gen(function* () {
      const stream = SegmentStream.fromInput({ path: "text", content: "abcdefghijklmnopqrstuvwxyz" })
      let measuredTail = false
      const policy = { maxTokens: 6, overlapTokens: 2 }
      const count = (value: string) => {
        if (String.includes(value, "z")) {
          measuredTail = true
        }
        return value.length
      }
      const counter = { fits: (value: string, limit: number) => count(value) <= limit, count }
      const first = yield* stream.pipe(
        Stream.take(1),
        Stream.runCollect,
        Effect.provideService(SegmentationPolicy, policy),
        Effect.provideService(TokenCounter, Effect.succeed(counter))
      )
      assert.deepEqual(Array.map(first, Segment.content), ["abcdef"])
      assert.isFalse(measuredTail)
      const all = yield* stream.pipe(
        Stream.runCollect,
        Effect.provideService(SegmentationPolicy, policy),
        Effect.provideService(TokenCounter, Effect.succeed(counter))
      )
      assert.deepEqual(Array.map(all, Segment.content), ["abcdef", "efghij", "ijklmn", "mnopqr", "qrstuv", "uvwxyz"])
    })
  )

  it.effect("keeps CRLF together at window boundaries and counts original lines", () =>
    Effect.gen(function* () {
      const parts = yield* Stream.runCollect(
        SegmentStream.fromInput({ path: "text", content: "abc\r\ndef\r\nghi" })
      ).pipe(
        Effect.provideService(SegmentationPolicy, { maxTokens: 4, overlapTokens: 0 }),
        Effect.provideService(
          TokenCounter,
          Effect.succeed({
            fits: (value, limit) => value.length <= limit,
            count: (value) => value.length
          })
        )
      )
      assert.deepEqual(Array.map(parts, Segment.content), ["abc", "\r\nde", "f\r\ng", "hi"])
      assert.deepEqual(
        Array.map(parts, (part) => {
          const location = Segment.location(part)
          assert.isDefined(location)
          return [location.start.line, location.start.column, location.end.line, location.end.column]
        }),
        [
          [1, 1, 1, 4],
          [1, 4, 2, 3],
          [2, 3, 3, 2],
          [3, 2, 3, 4]
        ]
      )
    })
  )

  it.effect("fails with a SegmentationError when the token budget cannot fit a single character", () =>
    Effect.gen(function* () {
      const error = yield* Stream.runCollect(SegmentStream.fromInput({ path: "wide.txt", content: "ab" })).pipe(
        Effect.flip,
        Effect.provideService(SegmentationPolicy, { maxTokens: 1, overlapTokens: 0 }),
        Effect.provideService(
          TokenCounter,
          Effect.succeed({
            fits: (value, limit) => value.length * 2 <= limit,
            count: (value) => value.length * 2
          })
        )
      )
      assert.strictEqual(error._tag, "SegmentationError")
      assert.strictEqual(error.path, "wide.txt")
    })
  )
})

describe("segment stream packing", () => {
  const counter = { fits: (value: string, limit: number) => value.length <= limit, count: String.length }
  const packed = (stream: SegmentStream.SegmentStream, maxTokens: number) =>
    stream.pipe(
      SegmentStream.pack,
      Stream.runCollect,
      Effect.provideService(SegmentationPolicy, { maxTokens, overlapTokens: 2 }),
      Effect.provideService(TokenCounter, Effect.succeed(counter))
    )

  it.effect("joins consecutive segments while they fit and makes one segment of a file that fits", () =>
    Effect.gen(function* () {
      const input = { path: "text", content: "aa\nbb\ncc\ndd\nee" }
      const lines = SegmentStream.fromLines(input, () => true)
      const apart = yield* packed(lines, 4)
      assert.deepEqual(Array.map(apart, Segment.content), ["aa\n", "bb\n", "cc\n", "dd\n", "ee"])
      const pairs = yield* packed(lines, 6)
      assert.deepEqual(Array.map(pairs, Segment.content), ["aa\nbb\n", "cc\ndd\n", "ee"])
      assert.deepEqual<unknown>(Array.map(pairs, Segment.location), [
        { start: { line: 1, column: 1 }, end: { line: 3, column: 1 } },
        { start: { line: 3, column: 1 }, end: { line: 5, column: 1 } },
        { start: { line: 5, column: 1 }, end: { line: 5, column: 3 } }
      ])
      const whole = yield* packed(lines, input.content.length)
      assert.deepEqual(whole, [{ input }])
      const none = yield* packed(Stream.empty, 6)
      assert.isEmpty(none)
    })
  )

  it.effect("leaves the overlapping windows of an oversize unit apart and joins what follows the last one", () =>
    Effect.gen(function* () {
      const input = { path: "text", content: "abcdefghij\nk\n" }
      const parts = yield* packed(
        SegmentStream.fromLines(input, () => true),
        6
      )
      assert.deepEqual(Array.map(parts, Segment.content), ["abcdef", "efghij", "ij\nk\n"])
    })
  )
})
