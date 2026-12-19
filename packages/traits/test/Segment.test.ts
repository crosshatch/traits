import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, pipe, Schema as S } from "effect"

import { Offset } from "../schema/Offset.ts"
import { OffsetRange } from "../schema/OffsetRange.ts"
import { PositionFromString } from "../schema/Position.ts"
import { PositionRange, PositionRangeFromString } from "../schema/PositionRange.ts"
import * as Segment from "../Segmentation/Segment.ts"

describe("segment schema and accessors", () => {
  it("validates half-open offsets and checks them against the source", () => {
    const valid = S.is(OffsetRange)
    assert.isTrue(valid({ start: 0, end: 0 }))
    assert.isFalse(valid({ start: -1, end: 1 }))
    assert.isFalse(valid({ start: 1.5, end: 2 }))
    assert.isFalse(valid({ start: 2, end: 1 }))

    const input = { path: "example", content: "abc" }
    const segment = S.is(Segment.Segment)
    assert.isTrue(segment({ input }))
    assert.isTrue(segment({ input, offsets: { start: 1, end: 3 } }))
    assert.isFalse(segment({ input, offsets: { start: 1, end: 1 } }))
    assert.isFalse(segment({ input, offsets: { start: 0, end: 4 } }))
  })

  it("requires ordered, nonempty ranges with positive coordinates", () => {
    const valid = S.is(PositionRange)
    const start = { line: 2, column: 4 }
    assert.isTrue(valid({ start, end: { line: 3, column: 1 } }))
    assert.isFalse(valid({ start, end: start }))
    assert.isFalse(valid({ start, end: { line: 2, column: 3 } }))
    assert.isFalse(valid({ start, end: { line: 3, column: 0 } }))
  })

  it.effect("round-trips positions and half-open locations as source coordinates", () =>
    Effect.gen(function* () {
      const start = yield* pipe("12:4", S.decodeEffect(PositionFromString))
      assert.deepEqual<unknown>(start, { line: 12, column: 4 })
      const encodedPosition = yield* pipe(start, S.encodeEffect(PositionFromString))
      assert.strictEqual(encodedPosition, "12:4")

      const location = yield* pipe("12:4-13:1", S.decodeEffect(PositionRangeFromString))
      assert.deepEqual<unknown>(location, { start, end: { line: 13, column: 1 } })
      const encodedLocation = yield* pipe(location, S.encodeEffect(PositionRangeFromString))
      assert.strictEqual(encodedLocation, "12:4-13:1")
      const decode = S.decodeUnknownOption(PositionRangeFromString)
      for (const invalid of ["12:4", "0:1-2:1", "1:1-2:0", "1:2.5-2:1", "1:2-1:2", "2:1-1:2"]) {
        assert.isTrue(Option.isNone(decode(invalid)))
      }
    })
  )

  it("derives half-open UTF-16 positions for out-of-order, overlapping ranges", () => {
    const input = { path: "example", content: "🌲\r\nb\rc\nd" }
    for (const [start, end, expected, line, column, endLine, endColumn] of [
      [6, 9, "c\nd", 3, 1, 4, 2],
      [0, 4, "🌲\r\n", 1, 1, 2, 1],
      [0, 2, "🌲", 1, 1, 1, 3],
      [4, 8, "b\rc\n", 2, 1, 4, 1],
      [2, 4, "\r\n", 1, 3, 2, 1]
    ] as const) {
      const offsets = { start: Offset.make(start), end: Offset.make(end) }
      const part = { input, offsets }
      assert.deepEqual<unknown>(Segment.location(part), {
        start: { line, column },
        end: { line: endLine, column: endColumn }
      })
      assert.strictEqual(Segment.content(part), expected)
    }
  })
})
