import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import * as Stream from "effect/Stream"

import { FilePin, Offset } from "../schema/index.ts"
import { cachedSegments } from "../Segmentation/cachedSegments.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { SegmentationPolicy } from "../Segmentation/SegmentationPolicy.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as TestDatabase from "./TestDatabase.ts"

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("cachedSegments", (it) => {
  it.effect("reuses overlapping ranges only for the same file, content, segmenter and token policy", () =>
    Effect.gen(function* () {
      let calls = 0
      const read = Effect.fnUntraced(function* (
        content: string,
        {
          version = 1,
          maxTokens = 3,
          path = "a.ts"
        }: { readonly version?: number; readonly maxTokens?: number; readonly path?: string } = {}
      ) {
        const input = { path, content }
        const pin = yield* FilePin.fromInput(input)
        return yield* cachedSegments(input, pin.digest).pipe(
          Effect.provideService(SegmentationPolicy, { maxTokens, overlapTokens: 1 }),
          Effect.provideService(Segmenter, {
            cacheVersion: version,
            segment: (source) =>
              Stream.suspend(() => {
                calls++
                return Stream.make(
                  Segment.fromInput(source, { start: Offset.make(0), end: Offset.make(3) }),
                  Segment.fromInput(source, { start: Offset.make(2), end: Offset.make(5) })
                )
              })
          }),
          Effect.map(Array.map(Segment.content))
        )
      })
      yield* read("abcde")
      const warm = yield* read("abcde")
      assert.deepEqual(warm, ["abc", "cde"])
      assert.strictEqual(calls, 1)
      const db = yield* SqlClient.SqlClient
      yield* db`UPDATE segmentBoundaries SET ranges = '[{"start":1,"end":5}]'`
      const repaired = yield* read("abcde")
      assert.deepEqual(repaired, warm)
      yield* read("abcde")
      assert.strictEqual(calls, 2)
      const edited = yield* read("bcdef")
      assert.deepEqual(edited, ["bcd", "def"])
      yield* read("bcdef", { version: 2 })
      yield* read("bcdef", { version: 2, maxTokens: 4 })
      yield* read("bcdef", { version: 2, maxTokens: 4, path: "b.ts" })
      assert.strictEqual(calls, 6)
      const rows = yield* db`SELECT path FROM segmentBoundaries ORDER BY path`
      assert.deepEqual(rows, [{ path: "a.ts" }, { path: "b.ts" }])
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )
})
