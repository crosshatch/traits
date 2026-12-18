import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, Exit, FileSystem, Layer, Path, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { Evaluation } from "../Evaluation/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as Mutex from "../util/Mutex.ts"

const digest = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const changed = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const file = "src/index.ts"
const pass = { threshold: 0.5, segments: [{ adherence: 0.9 }] } as const
const fail = {
  threshold: 0.5,
  segments: [{ adherence: 0.9 }, { location: { start: 1, end: 2 }, adherence: 0.4 }]
} as const
const original = {
  traits: { example: digest, other: digest },
  files: {
    [file]: { digest, traits: { example: pass, other: pass } },
    "src/other.ts": { digest, traits: { example: fail } },
    "src/both.ts": { digest, traits: { example: pass, other: pass } }
  }
} as const
const example = { digest, trait: { name: "example", purpose: "Example" } }
const other = { digest, trait: { name: "other", purpose: "Other" } }

/** Validate the way the state and report are decoded, where an unknown key is an error. */
const accepts = (schema: Parameters<typeof S.decodeUnknownExit>[0]) => {
  const decode = S.decodeUnknownExit(schema, { onExcessProperty: "error" })
  return (value: unknown) => Exit.isSuccess(decode(value))
}

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("TraitsState", (it) => {
  it.effect("reads and atomically writes the workspace state independently of the working directory", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const workspace = TraitsState.layerFromFs.pipe(
        Layer.provide(Mutex.layer(root)),
        Layer.provide(Layer.succeed(GitRoot, { root, main: undefined }))
      )
      yield* Effect.gen(function* () {
        const store = yield* TraitsState.TraitsStateStore
        const empty = yield* store.read
        assert.deepEqual<unknown>(empty, TraitsState.empty)
        const state = yield* S.decodeEffect(TraitsState.TraitsState)(original)
        yield* store.update(() => state)
        const entries = yield* fs.readDirectory(root)
        assert.sameMembers(entries, [".traits", "traits.state"])
        const saved = yield* store.read
        assert.deepEqual<unknown>(saved, state)
        yield* fs.writeFileString(
          path.join(root, "traits.state"),
          `{"traits":{},"files":{"src/a":{"digest":"${digest}","traits":{"missing":{"threshold":0.5,"segments":[{"adherence":0.9}]}}}}}`
        )
        const error = yield* Effect.flip(store.read)
        assert.strictEqual(error._tag, "SchemaError")
      }).pipe(Effect.provide(workspace))
    })
  )

  it("stores only finished assessments", () => {
    const valid = accepts(TraitsState.TraitsState)
    const withOutcome = (outcome: unknown) => ({
      traits: { example: digest },
      files: { [file]: { digest, traits: { example: outcome } } }
    })
    assert.isTrue(valid(withOutcome(pass)))
    assert.isFalse(valid(withOutcome({ _tag: "Assessed", assessment: pass })))
    assert.isFalse(valid(withOutcome({ _tag: "Excluded", by: "path" })))
    assert.isFalse(valid(withOutcome({ _tag: "Incomplete", reason: { _tag: "BudgetExhausted" } })))
    assert.isFalse(valid({ traits: { "traits/example.md": digest }, files: {} }))
  })

  it.effect("invalidates a changed trait across all files and preserves unrelated current results", () =>
    Effect.gen(function* () {
      const state = yield* S.decodeEffect(TraitsState.TraitsState)(original)
      const run = yield* S.decodeEffect(Evaluation)({
        traits: [{ ...example, digest: changed }],
        files: { [file]: { digest, traits: { example: { _tag: "Assessed", assessment: fail } } } }
      })
      const resolved = run.traits[0]
      assert.isDefined(resolved)
      assert.isUndefined(TraitsState.lookup(state)(file, state.files[file]!.digest, resolved))
      const next = TraitsState.merge(state, run)
      assert.deepEqual<unknown>(TraitsState.lookup(next)(file, state.files[file]!.digest, resolved), fail)
      assert.isUndefined(TraitsState.lookup(next)(file, resolved.digest, resolved))
      assert.deepEqual<unknown>(next.traits, { example: changed, other: digest })
      assert.deepEqual<unknown>(next.files[file]?.traits, { example: fail, other: pass })
      assert.isUndefined(next.files["src/other.ts"])
      assert.deepEqual<unknown>(next.files["src/both.ts"]?.traits, { other: pass })
      assert.deepEqual<unknown>(state.files[file]?.traits, { example: pass, other: pass })
    })
  )

  it.effect("replaces a changed file, leaving out exclusions and incomplete work without losing other files", () =>
    Effect.gen(function* () {
      const state = yield* S.decodeEffect(TraitsState.TraitsState)(original)
      const run = yield* S.decodeEffect(Evaluation)({
        traits: [example, other],
        files: {
          [file]: {
            digest: changed,
            traits: {
              example: { _tag: "Assessed", assessment: fail },
              other: { _tag: "Incomplete", reason: { _tag: "BudgetExhausted" }, partial: pass }
            }
          },
          "src/other.ts": { digest: changed, traits: { example: { _tag: "Excluded", by: "content" } } },
          "src/both.ts": { digest, traits: { example: { _tag: "Excluded", by: "path" } } }
        }
      })
      const next = TraitsState.merge(state, run)
      assert.deepEqual<unknown>(next.files[file], { digest: changed, traits: { example: fail } })
      assert.isUndefined(next.files["src/other.ts"])
      assert.deepEqual<unknown>(next.files["src/both.ts"], state.files["src/both.ts"])
      assert.isTrue(S.is(TraitsState.TraitsState)(next))
    })
  )
})
