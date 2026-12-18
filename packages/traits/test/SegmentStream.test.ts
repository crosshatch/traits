import { assert, describe, it } from "@effect/vitest"
import { Array, Effect, Stream, String } from "effect"

import * as Segment from "../Segmentation/Segment.ts"
import { SegmentationPolicy } from "../Segmentation/SegmentationPolicy.ts"
import * as SegmentStream from "../Segmentation/SegmentStream/SegmentStream.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"

describe("segment stream windowing", () => {
  it.effect("honors exact fallback overlap and stops measuring after the first requested window", () =>
    Effect.gen(function* () {
      const input = { path: "text", content: "abcdefghijklmnopqrstuvwxyz" }
      const stream = SegmentStream.fromInput(input)
      let measuredTail = false
      const policy = { maxTokens: 6, overlapTokens: 2 }
      const count = (value: string) => {
        if (String.includes(value, "z")) measuredTail = true
        return value.length
      }
      const counter = { fits: (value: string, limit: number) => count(value) <= limit, count }
      const first = yield* stream.pipe(
        Stream.take(1),
        Stream.runCollect,
        Effect.provideService(SegmentationPolicy, policy),
        Effect.provideService(TokenCounter, counter)
      )
      assert.deepEqual(Array.map(first, Segment.content), ["abcdef"])
      assert.isFalse(measuredTail)
      const all = yield* stream.pipe(
        Stream.runCollect,
        Effect.provideService(SegmentationPolicy, policy),
        Effect.provideService(TokenCounter, counter)
      )
      assert.deepEqual(Array.map(all, Segment.content), ["abcdef", "efghij", "ijklmn", "mnopqr", "qrstuv", "uvwxyz"])
    })
  )

  it.effect("keeps CRLF together at window boundaries and counts original lines", () =>
    Effect.gen(function* () {
      const input = { path: "text", content: "abc\r\ndef\r\nghi" }
      const parts = yield* Stream.runCollect(SegmentStream.fromInput(input)).pipe(
        Effect.provideService(SegmentationPolicy, { maxTokens: 4, overlapTokens: 0 }),
        Effect.provideService(TokenCounter, {
          fits: (value, limit) => value.length <= limit,
          count: (value) => value.length
        })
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
})
