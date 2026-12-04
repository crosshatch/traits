import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema as S } from "effect"

import { matcher, Patterns } from "../util/Patterns.ts"

const decode = S.decodeUnknownEffect(Patterns)

describe("patterns", () => {
  it.effect("decode one pattern on its own or a list, and refuse blank or empty ones", () =>
    Effect.gen(function* () {
      const one = yield* decode("**/*.ts")
      expect(one).toBe("**/*.ts")
      const list = yield* decode(["**/*.ts", "**/*.tsx"])
      expect(list).toStrictEqual(["**/*.ts", "**/*.tsx"])
      const blank = yield* Effect.flip(decode("  "))
      expect(blank._tag).toBe("SchemaError")
      const empty = yield* Effect.flip(decode([]))
      expect(empty._tag).toBe("SchemaError")
    })
  )

  it.effect("match a path that any one of them matches, names starting with . included", () =>
    Effect.gen(function* () {
      const list = yield* decode(["src/**/*.ts", "*.json"])
      const one = yield* decode("**/*.{ts,tsx}")
      const inList = matcher(list)
      const inOne = matcher(one)
      expect([
        inList("src/a/b.ts"),
        inList("src/.cache/b.ts"),
        inList("package.json"),
        inList("test/b.ts"),
        inOne("a/b.tsx"),
        inOne("a/b.js")
      ]).toStrictEqual([true, true, true, false, true, false])
    })
  )
})
