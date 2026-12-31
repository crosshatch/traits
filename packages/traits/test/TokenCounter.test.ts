import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"

import { TokenCounter } from "../Segmentation/TokenCounter.ts"

describe("default token counter", () => {
  it.effect("counts special-token spellings as ordinary source text", () =>
    Effect.gen(function* () {
      const counter = yield* yield* TokenCounter
      const source = "<|endoftext|>"
      assert.isTrue(counter.fits(source, 7))
      assert.isFalse(counter.fits(source, 6))
    })
  )
})
