import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"

import { TokenCounter } from "../Segmentation/TokenCounter.ts"

describe("default token counter", () => {
  it.effect("counts special-token spellings as ordinary source text", () =>
    Effect.gen(function* () {
      const counter = yield* TokenCounter
      const source = "<|endoftext|>"
      const count = yield* counter.count(source)
      assert.strictEqual(count, 7)
      const within = yield* counter.fits(source, 7)
      assert.isTrue(within)
      const over = yield* counter.fits(source, 6)
      assert.isFalse(over)
    })
  )
})
