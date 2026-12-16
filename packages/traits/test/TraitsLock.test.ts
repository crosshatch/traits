import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Schema as S } from "effect"

import * as TraitsLock from "../TraitsLock.ts"

const digest = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const trait = "traits/example.md"
const file = "src/index.ts"

layer(NodeServices.layer)("TraitsLock", (it) => {
  it.effect("round-trips passing, whole-file and localized results across runs", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const previous = process.cwd()
      yield* Effect.addFinalizer(() => Effect.sync(() => process.chdir(previous)))
      process.chdir(directory)
      const empty = yield* TraitsLock.read()
      assert.deepEqual(empty, { traits: {}, evaluations: {} })
      const lock = yield* S.decodeEffect(TraitsLock.TraitsLock)({
        traits: { [trait]: { name: "example", digest } },
        evaluations: {
          [file]: { digest, traits: { [trait]: {} } },
          "src/other.ts": { digest, traits: { [trait]: { violations: [{}, { location: { start: 1, end: 2 } }] } } }
        }
      })
      yield* TraitsLock.write(lock)
      const entries = yield* fs.readDirectory(directory)
      assert.deepEqual(entries, ["traits.lock"])
      const saved = yield* TraitsLock.read()
      assert.deepEqual(saved, lock)
    })
  )

  it("rejects empty violation lists and files without completed evaluations", () => {
    assert.isFalse(S.is(TraitsLock.TraitEvaluation)({ violations: [] }))
    assert.isFalse(S.is(TraitsLock.FileEvaluation)({ digest, traits: {} }))
  })
})
