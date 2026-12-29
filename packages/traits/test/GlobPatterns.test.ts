import { assert, describe, it } from "@effect/vitest"
import { Effect, pipe, Schema as S } from "effect"

import { GlobPatterns } from "../schema/index.ts"

describe("glob patterns", () => {
  it.effect("match everything under a directory named with a trailing slash", () =>
    Effect.gen(function* () {
      const patterns = yield* pipe(["src/"], S.decodeEffect(S.NonEmptyArray(GlobPatterns.GlobPattern)))
      const matches = GlobPatterns.matcher(patterns)
      const covers = GlobPatterns.covering(patterns)
      assert.isTrue(matches("src/nested/a.ts"))
      assert.isTrue(covers("src/nested/a.ts"))
      assert.isFalse(matches("lib/src.ts"))
      assert.isFalse(covers("lib/a.ts"))
    })
  )
})
