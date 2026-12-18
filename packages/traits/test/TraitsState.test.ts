import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, Exit, FileSystem, Layer, Path, pipe, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsState from "../TraitsState/index.ts"
import { Digest } from "../util/Digest.ts"
import * as Mutex from "../util/Mutex.ts"

const digest = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const changed = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const file = "src/index.ts"
const pass = { threshold: 0.5, segments: [{ adherence: 0.9 }] } as const
const encodedFail = {
  threshold: 0.5,
  segments: [{ adherence: 0.9 }, { location: "1:2-2:3", adherence: 0.4 }]
} as const
const fail = {
  threshold: 0.5,
  segments: [
    { adherence: 0.9 },
    { location: { start: { line: 1, column: 2 }, end: { line: 2, column: 3 } }, adherence: 0.4 }
  ]
} as const
const original = {
  evaluator: digest,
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
        const state = yield* pipe(original, S.decodeEffect(TraitsState.TraitsState))
        yield* store.update(() => state)
        const entries = yield* fs.readDirectory(root)
        assert.sameMembers(entries, [".traits", "traits.state"])
        const content = yield* fs.readFileString(path.join(root, "traits.state"))
        assert.include(content, '"location": "1:2-2:3"')
        const saved = yield* store.read
        assert.deepEqual<unknown>(saved, state)
        yield* fs.writeFileString(
          path.join(root, "traits.state"),
          `{"evaluator":"${digest}","traits":{},"files":{"src/a":{"digest":"${digest}","traits":{"missing":{"threshold":0.5,"segments":[{"adherence":0.9}]}}}}}`
        )
        const error = yield* Effect.flip(store.read)
        assert.strictEqual(error._tag, "SchemaError")
      }).pipe(Effect.provide(workspace))
    })
  )

  it("stores only finished assessments", () => {
    const valid = accepts(TraitsState.TraitsState)
    assert.isFalse(valid({ traits: {}, files: {} }))
    const withOutcome = (outcome: unknown) => ({
      evaluator: digest,
      traits: { example: digest },
      files: { [file]: { digest, traits: { example: outcome } } }
    })
    assert.isTrue(valid(withOutcome(pass)))
    assert.isFalse(valid(withOutcome(fail)))
    assert.isFalse(valid(withOutcome({ _tag: "Assessed", assessment: pass })))
    assert.isFalse(valid(withOutcome({ _tag: "Excluded", by: "path" })))
    assert.isFalse(valid(withOutcome({ _tag: "Incomplete", reason: { _tag: "BudgetExhausted" } })))
    assert.isFalse(valid({ evaluator: digest, traits: { "traits/example.md": digest }, files: {} }))
  })

  it.effect("keeps only current files and referenced trait versions", () =>
    Effect.gen(function* () {
      const state = yield* pipe(original, S.decodeEffect(TraitsState.TraitsState))
      const run = yield* pipe(
        {
          evaluator: digest,
          traits: [{ ...example, digest: changed }],
          files: { [file]: { digest, traits: { example: { _tag: "Assessed", assessment: encodedFail } } } }
        },
        S.decodeEffect(Evaluation)
      )
      const resolved = run.traits[0]
      assert.isDefined(resolved)
      assert.isUndefined(TraitsState.lookup(state, run.evaluator)(file, state.files[file]!.digest, resolved))
      const next = TraitsState.fromEvaluation(run, state)
      assert.deepEqual<unknown>(
        TraitsState.lookup(next, run.evaluator)(file, state.files[file]!.digest, resolved),
        fail
      )
      assert.isUndefined(TraitsState.lookup(next, run.evaluator)(file, resolved.digest, resolved))
      assert.deepEqual<unknown>(next, {
        evaluator: digest,
        traits: { example: changed },
        files: { [file]: { digest, traits: { example: fail } } }
      })
      assert.deepEqual<unknown>(
        TraitsState.fromEvaluation({ evaluator: run.evaluator, traits: [], files: {} }, state),
        TraitsState.empty(run.evaluator)
      )
      assert.deepEqual<unknown>(state.files[file]?.traits, { example: pass, other: pass })
    })
  )

  it.effect("drops exclusions and partial results while retaining matching concurrent completions", () =>
    Effect.gen(function* () {
      const state = yield* pipe(original, S.decodeEffect(TraitsState.TraitsState))
      const run = yield* pipe(
        {
          evaluator: digest,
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
        evaluator: run.evaluator,
        files: { ...state.files, "src/concurrent.ts": state.files[file]! }
      }
      const otherEvaluator = { ...concurrent, evaluator: Digest.make(changed) }
      const refreshed = TraitsState.fromEvaluation(run, otherEvaluator)
      assert.deepEqual<unknown>(refreshed.files, { [file]: { digest: changed, traits: { example: fail } } })
      const next = TraitsState.fromEvaluation(run, concurrent)
      assert.deepEqual<unknown>(next.files["src/concurrent.ts"], { digest, traits: { example: pass } })
      assert.deepEqual<unknown>(next.files[file], { digest: changed, traits: { example: fail } })
      assert.isUndefined(next.files["src/other.ts"])
      assert.isUndefined(next.files["src/both.ts"])
      assert.deepEqual<unknown>(next.traits, { example: digest })
      assert.isTrue(S.is(TraitsState.TraitsState)(next))
    })
  )
})
