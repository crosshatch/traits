import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import * as Stream from "effect/Stream"

import { FilePin, type Input } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { pinnedSegments } from "../Segmentation/pinnedSegments.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { SegmentationPolicy } from "../Segmentation/SegmentationPolicy.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import * as TestDatabase from "./TestDatabase.ts"

const input = { path: "a.txt", content: "abcde" }
const policy = { maxTokens: 3, overlapTokens: 1 }
const read = Effect.fnUntraced(function* (source: Input, settings = policy) {
  const file = yield* FilePin.fromInput(source)
  return yield* pinnedSegments(source, { file, readOnly: false }).pipe(
    Stream.map((entry) => Segment.content(entry.segment)),
    Stream.runCollect,
    Effect.provideService(SegmentationPolicy, settings)
  )
})

const warm = (source: Input, settings = policy) =>
  read(source, settings).pipe(
    Effect.provideService(Segmenter, { segment: () => assert.fail("Expected cached boundaries") })
  )

layer(
  Layer.mergeAll(
    NodeServices.layer,
    CryptoDigest.layerWebCrypto,
    DefaultSegmenter.layer,
    Layer.succeed(TokenCounter, {
      fits: (text, limit) => Effect.succeed(text.length <= limit),
      count: (text) => Effect.succeed(text.length)
    })
  )
)("pinnedSegments", (it) => {
  for (const [field, settings, expected] of [
    ["maxTokens", { ...policy, maxTokens: 4 }, ["abcd", "de"]],
    ["overlapTokens", { ...policy, overlapTokens: 0 }, ["abc", "de"]]
  ] as const) {
    it.effect(`replaces cached boundaries when only ${field} changes`, () =>
      Effect.gen(function* () {
        const initial = yield* read(input)
        assert.deepEqual(initial, ["abc", "cde"])
        const changed = yield* read(input, settings)
        assert.deepEqual<ReadonlyArray<string>>(changed, expected)
        const cached = yield* warm(input, settings)
        assert.deepEqual<ReadonlyArray<string>>(cached, expected)
        const db = yield* SqlClient.SqlClient
        const rows = yield* db`SELECT maxTokens, overlapTokens FROM segmentBoundaries`
        assert.deepEqual(rows, [settings])
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    )
  }

  it.effect("reuses overlapping ranges by path and digest", () =>
    Effect.gen(function* () {
      yield* read(input)
      const cached = yield* warm(input)
      assert.deepEqual(cached, ["abc", "cde"])
      const edited = { ...input, content: "bcdef" }
      const changed = yield* read(edited)
      assert.deepEqual(changed, ["bcd", "def"])
      const { digest } = yield* FilePin.fromInput(edited)
      yield* read({ ...edited, path: "b.txt" })
      const db = yield* SqlClient.SqlClient
      const rows = yield* db`SELECT path, digest FROM segmentBoundaries ORDER BY path`
      assert.deepEqual(rows, [
        { path: "a.txt", digest },
        { path: "b.txt", digest }
      ])
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )

  it.effect("repairs malformed, incomplete or non-advancing ranges and respects character boundaries", () =>
    Effect.gen(function* () {
      const source = { ...input, content: "a😀bc" }
      const db = yield* SqlClient.SqlClient
      const expected = yield* read(source)
      for (const ranges of [
        "invalid",
        '[{"start":1,"end":5}]',
        '[{"start":0,"end":3},{"start":0,"end":5}]',
        '[{"start":0,"end":2},{"start":2,"end":5}]'
      ]) {
        yield* db`UPDATE segmentBoundaries SET ranges = ${ranges}`
        const repaired = yield* read(source)
        assert.deepEqual(repaired, expected)
        const cached = yield* warm(source)
        assert.deepEqual(cached, expected)
      }
      const empty = { ...input, content: "" }
      yield* read(empty)
      const whole = yield* warm(empty)
      assert.deepEqual(whole, [""])
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )
})
