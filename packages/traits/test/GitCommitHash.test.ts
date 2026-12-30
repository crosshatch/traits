import { assert, describe, it } from "@effect/vitest"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { GitCommitHash } from "../schema/index.ts"

describe("commit hash validation", () => {
  it("accepts only full lowercase SHA-1 and SHA-256 commit hashes", () => {
    const valid = S.is(GitCommitHash)
    for (const length of [40, 64]) {
      assert.isTrue(valid(String.repeat("a", length)))
      assert.isFalse(valid(String.repeat("A", length)))
      assert.isFalse(valid(String.repeat("g", length)))
    }
    for (const length of [0, 7, 39, 41, 63, 65]) {
      assert.isFalse(valid(String.repeat("0", length)))
    }
  })
})
