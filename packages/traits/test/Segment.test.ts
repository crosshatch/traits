import { assert, describe, it } from "@effect/vitest"
import { Schema as S } from "effect"

import { Offset } from "../schema/Offset.ts"
import { OffsetRange } from "../schema/OffsetRange.ts"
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

  it("derives inclusive lines for out-of-order, overlapping ranges", () => {
    const input = { path: "example", content: "🌲\r\nb\rc\nd" }
    for (const [start, end, expected, first, last] of [
      [6, 9, "c\nd", 3, 4],
      [0, 4, "🌲\r\n", 1, 1],
      [4, 8, "b\rc\n", 2, 3]
    ] as const) {
      const offsets = { start: Offset.make(start), end: Offset.make(end) }
      const part = { input, offsets }
      const location = Segment.location(part)
      assert.isDefined(location)
      assert.strictEqual<number>(location.start, first)
      assert.strictEqual<number>(location.end, last)
      assert.strictEqual(Segment.content(part), expected)
    }
  })
})
