import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, Exit, FileSystem, Layer, Path, pipe, Schema as S, String } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { defaultThreshold as threshold } from "../schema/Threshold.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Mutex from "../util/Mutex.ts"

const digest = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const changed = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const file = "src/index.ts"
const pass = { segments: [{ applicability: 1, adherence: 0.9 }] } as const
const encodedFail = {
  segments: [
    { applicability: 1, adherence: 0.9 },
    { location: "1:2-2:3", applicability: 1, adherence: 0.4 }
  ]
} as const
const fail = {
  segments: [
    { applicability: 1, adherence: 0.9 },
    { location: { start: { line: 1, column: 2 }, end: { line: 2, column: 3 } }, applicability: 1, adherence: 0.4 }
  ]
} as const
const original = {
  model: "openrouter/vendor/example",
  threshold,
  traits: { example: digest, other: digest },
  files: {
    [file]: { digest, traits: { example: pass, other: pass } },
    "src/other.ts": { digest, traits: { example: encodedFail } },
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
        assert.isUndefined(empty)
        yield* fs.writeFileString(
          path.join(root, "traits.state"),
          `{"model":"openai/example","traits":{"example":"${digest}"},"files":{"file.ts":{"digest":"${digest}","traits":{"example":{"threshold":[0.6,0.7],"segments":[{"applicability":1,"adherence":0.5}]}}}}}`
        )
        const obsolete = yield* Effect.flip(store.read)
        assert.strictEqual(obsolete._tag, "SchemaError")
        const state = yield* pipe(original, S.decodeEffect(TraitsState.TraitsState))
        const rejected = yield* Effect.flip(store.update(() => state))
        assert.strictEqual(rejected._tag, "SchemaError")
        yield* fs.remove(path.join(root, "traits.state"))
        yield* store.update(() => state)
        const entries = yield* fs.readDirectory(root)
        assert.sameMembers(entries, [".traits", "traits.state"])
        const content = yield* fs.readFileString(path.join(root, "traits.state"))
        assert.lengthOf(String.split(content, "threshold:"), 2)
        assert.include(content, "model: openrouter/vendor/example")
        assert.include(content, "location: 1:2-2:3")
        const saved = yield* store.read
        assert.deepEqual<unknown>(saved, state)
        const legacy = yield* JsonString.encode(TraitsState.TraitsState)(state)
        const target = path.join(root, "traits.state")
        yield* fs.writeFileString(target, legacy)
        yield* store.update((previous) => {
          assert.deepEqual<unknown>(previous, state)
          return previous ?? state
        })
        const migrated = yield* fs.readFileString(target)
        assert.strictEqual(migrated, content)
        yield* fs.writeFileString(target, "files: [")
        const malformed = yield* Effect.flip(store.update(() => state))
        assert.strictEqual(malformed._tag, "SchemaError")
        const unchanged = yield* fs.readFileString(target)
        assert.strictEqual(unchanged, "files: [")
        yield* fs.writeFileString(
          path.join(root, "traits.state"),
          `{"model":"openai/example","threshold":[0.45,0.55],"traits":{},"files":{"src/a":{"digest":"${digest}","traits":{"missing":{"segments":[{"applicability":1,"adherence":0.9}]}}}}}`
        )
        const error = yield* Effect.flip(store.read)
        assert.strictEqual(error._tag, "SchemaError")
      }).pipe(Effect.provide(workspace))
    })
  )

  it("stores only finished assessments", () => {
    const valid = accepts(TraitsState.TraitsState)
    assert.isFalse(valid({ traits: {}, files: {} }))
    assert.isFalse(valid({ ...original, model: "unknown/example" }))
    assert.isFalse(valid({ ...original, model: "openai/" }))
    const withOutcome = (outcome: unknown) => ({
      model: "openrouter/vendor/example",
      threshold,
      traits: { example: digest },
      files: { [file]: { digest, traits: { example: outcome } } }
    })
    assert.isTrue(valid(withOutcome(pass)))
    assert.isFalse(valid(withOutcome({ segments: [{ applicability: 1, adherence: 0.9, disputed: "Passed" }] })))
    assert.isFalse(valid({ ...original, threshold: [0.8, 0.5] }))
    assert.isFalse(valid(withOutcome({ threshold, ...pass })))
    assert.isFalse(valid(withOutcome(fail)))
    assert.isFalse(valid(withOutcome({ _tag: "Assessed", assessment: pass })))
    assert.isFalse(valid(withOutcome({ _tag: "Excluded", by: "path" })))
    assert.isFalse(valid(withOutcome({ _tag: "Incomplete", reason: { _tag: "BudgetExhausted" } })))
    assert.isFalse(
      valid({ model: "openrouter/vendor/example", threshold, traits: { "traits/example.md": digest }, files: {} })
    )
  })

  it.effect("keeps only current files and referenced trait versions", () =>
    Effect.gen(function* () {
      const state = yield* pipe(original, S.decodeEffect(TraitsState.TraitsState))
      const run = yield* pipe(
        {
          model: "openrouter/vendor/example",
          threshold,
          traits: [{ ...example, digest: changed }],
          files: { [file]: { digest, traits: { example: { _tag: "Assessed", assessment: encodedFail } } } }
        },
        S.decodeEffect(Evaluation)
      )
      const resolved = run.traits[0]
      assert.isDefined(resolved)
      const lookupSaved = TraitsState.lookup(state, run.model, run.threshold)
      assert.isUndefined(lookupSaved(file, state.files[file]!.digest, resolved))
      const next = TraitsState.fromEvaluation(run, state)
      const lookupNext = TraitsState.lookup(next, run.model, run.threshold)
      assert.deepEqual<unknown>(lookupNext(file, state.files[file]!.digest, resolved), fail)
      assert.isUndefined(lookupNext(file, resolved.digest, resolved))
      assert.deepEqual<unknown>(next, {
        model: run.model,
        threshold,
        traits: { example: changed },
        files: { [file]: { digest, traits: { example: fail } } }
      })
      assert.deepEqual<unknown>(
        TraitsState.fromEvaluation({ model: run.model, threshold, traits: [], files: {} }, state),
        TraitsState.empty(run.model, run.threshold)
      )
      assert.deepEqual<unknown>(state.files[file]?.traits, { example: pass, other: pass })
    })
  )

  it.effect("drops exclusions and partial results while retaining matching concurrent completions", () =>
    Effect.gen(function* () {
      const state = yield* pipe(original, S.decodeEffect(TraitsState.TraitsState))
      const run = yield* pipe(
        {
          model: "openrouter/vendor/example",
          threshold,
          traits: [example, other],
          files: {
            [file]: {
              digest: changed,
              traits: {
                example: { _tag: "Assessed", assessment: encodedFail },
                other: { _tag: "Incomplete", reason: { _tag: "BudgetExhausted" }, partial: pass }
              }
            },
            "src/other.ts": { digest: changed, traits: { example: { _tag: "Excluded", by: "content" } } },
            "src/both.ts": { digest, traits: { example: { _tag: "Excluded", by: "path" } } },
            "src/concurrent.ts": {
              digest,
              traits: { example: { _tag: "Incomplete", reason: { _tag: "BudgetExhausted" } } }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const concurrent = {
        ...state,
        model: run.model,
        files: { ...state.files, "src/concurrent.ts": state.files[file]! }
      }
      const otherModel = { ...concurrent, model: { provider: "openai", model: "other" } as const }
      const refreshed = TraitsState.fromEvaluation(run, otherModel)
      assert.deepEqual<unknown>(refreshed.files, { [file]: { digest: changed, traits: { example: fail } } })
      const next = TraitsState.fromEvaluation(run, concurrent)
      assert.deepEqual<unknown>(next.files["src/concurrent.ts"], { digest, traits: { example: pass } })
      assert.deepEqual<unknown>(next.files[file], { digest: changed, traits: { example: fail } })
      assert.isUndefined(next.files["src/other.ts"])
      assert.isUndefined(next.files["src/both.ts"])
      assert.deepEqual<unknown>(next.traits, { example: digest })
      assert.isTrue(pipe(next, S.is(TraitsState.TraitsState)))
    })
  )
})
