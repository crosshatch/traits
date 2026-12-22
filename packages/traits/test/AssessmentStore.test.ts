import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { eq } from "drizzle-orm"
import { Array, Effect, FileSystem, Layer, pipe, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Assessment from "../Assessment/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import { Database } from "../Database/index.ts"
import { Threshold, Digest, Reason, WorkspacePath } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestTrait from "./TestTrait.ts"

const path = WorkspacePath.make("src/index.ts")
const resolve = (fields: Partial<typeof Trait.Trait.Encoded>) =>
  pipe(
    { name: "example", purpose: "Example", assertion: "Check this.", ...fields },
    S.decodeEffect(Trait.Trait),
    Effect.flatMap(TestTrait.resolve)
  )
const fixtures = Effect.gen(function* () {
  const model = yield* pipe("openrouter/vendor/example", S.decodeEffect(DecisionModelFromString))
  const other = yield* pipe("openai/example", S.decodeEffect(DecisionModelFromString))
  const digest = yield* pipe("content", Digest.fromJson(S.String))
  const changed = yield* pipe("changed", Digest.fromJson(S.String))
  const example = yield* resolve({})
  const revised = yield* resolve({ assertion: "Check that." })
  const dynamic = yield* resolve({ name: "dynamic", prelude: "Find callers." })
  const fail = yield* pipe(
    { segments: [{ scores: TestScores.make(1, 0.9) }, { location: "1:2-2:3", scores: TestScores.make(1, 0.4) }] },
    S.decodeEffect(Assessment.Assessment)
  )
  const pinned = (location: Assessment.Dismissal["location"], reason = Reason.make("Encoded")) => ({
    file: { path, digest },
    trait: example.file,
    value: { ...(location === undefined ? {} : { location }), reason }
  })
  return { pinned, target: { model, file: { path, digest } }, other, changed, example, revised, dynamic, fail }
})

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("AssessmentStore", (it) => {
  it.effect("finds a saved assessment only for the same model, file and trait versions", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      const { target, other, changed, example, revised, dynamic, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const empty = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.isUndefined(empty(example))
        const [document, excerpt] = fail.segments
        assert.isDefined(excerpt)
        yield* store.record(target, [{ resolved: example, segments: [excerpt], complete: true }])
        const missing = yield* store.lookup({
          target,
          threshold: Threshold.defaultThreshold,
          traits: [example],
          locations: [undefined]
        })
        assert.isUndefined(missing(example))
        yield* store.record(target, [
          { resolved: example, segments: [document], complete: true },
          { resolved: dynamic, ...fail, complete: true }
        ])
        const saved = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual(saved(example), { assessment: fail, complete: true })
        const whole = yield* store.lookup({
          target,
          threshold: Threshold.defaultThreshold,
          traits: [example],
          locations: [undefined]
        })
        assert.deepEqual(whole(example), { assessment: { segments: [document] }, complete: true })
        const ranged = yield* store.lookup({
          target,
          threshold: Threshold.defaultThreshold,
          traits: [example],
          locations: [excerpt.location]
        })
        assert.deepEqual(ranged(example), { assessment: { segments: [excerpt] }, complete: true })
        const changedFile = yield* store.lookup({
          target: { ...target, file: { path, digest: changed } },
          threshold: Threshold.defaultThreshold,
          traits: [example]
        })
        assert.isUndefined(changedFile(example))
        const revisedTrait = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [revised] })
        assert.isUndefined(revisedTrait(revised))
        const moved = { ...example, file: { ...example.file, path: "other/example.trait.md" } }
        const movedTrait = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [moved] })
        assert.isUndefined(movedTrait(moved))
        const dynamicTrait = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [dynamic] })
        assert.isUndefined(dynamicTrait(dynamic))
        const otherPath = yield* store.lookup({
          target: { ...target, file: { ...target.file, path: WorkspacePath.make("src/other.ts") } },
          threshold: Threshold.defaultThreshold,
          traits: [example]
        })
        assert.isUndefined(otherPath(example))
        const otherModel = yield* store.lookup({
          target: { ...target, model: other },
          threshold: Threshold.defaultThreshold,
          traits: [example]
        })
        assert.isUndefined(otherModel(example))
        const rows = yield* TestDatabase.assessments
        assert.lengthOf(rows, 1)

        yield* store.record({ model: other, file: { path, digest: changed } }, [
          { resolved: revised, ...fail, complete: true }
        ])
        const kept = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual(kept(example), { assessment: fail, complete: true })
        const replaced = yield* store.lookup({
          target: { model: other, file: { path, digest: changed } },
          threshold: Threshold.defaultThreshold,
          traits: [revised]
        })
        assert.deepEqual(replaced(revised), { assessment: fail, complete: true })
        const entries = yield* fs.readDirectory(root)
        assert.sameMembers(entries, ["traits.sqlite"])
      }).pipe(Effect.provide(TestDatabase.storeAt(root)))
    })
  )

  it.effect("loads only the requested trait revisions for an unchanged file", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { target, example, revised, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const update = { ...fail, complete: true }
        yield* store.record(target, [
          { resolved: example, ...update },
          { resolved: revised, ...update }
        ])
        const moved = { ...example, file: { ...example.file, path: "other/example.trait.md" } }
        const lookup = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [revised, moved] })
        assert.isUndefined(lookup(example))
        assert.isUndefined(lookup(moved))
        assert.deepEqual(lookup(revised), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("keeps a dismissal when a late evaluation reports the same scores", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const segment = fail.segments[1]!
        const entry = { resolved: example, segments: [segment], complete: true }
        const dismissal = pinned(segment.location)
        yield* store.record(target, [entry])
        yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal }]
        })
        yield* store.record(target, [entry])
        const saved = (yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] }))(
          example
        )
        assert.strictEqual(saved?.assessment.segments[0]?.dismissed, dismissal.value.reason)

        const changed = yield* pipe(
          { segments: [{ location: "1:2-2:3", scores: TestScores.make(1, 0.3) }] },
          S.decodeEffect(Assessment.Assessment)
        )
        yield* store.record(target, [{ resolved: example, ...changed, complete: true }])
        const updated = (yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] }))(
          example
        )
        assert.deepEqual(updated?.assessment, changed)
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("returns partial results and keeps them when a final write adds no segments", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const assessment: Assessment.Assessment = { segments: [fail.segments[1]!] }
        const update = { ...assessment, complete: false }
        yield* store.record(target, [{ resolved: example, ...update }])
        const partial = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual(partial(example), { assessment, complete: false })
        const dismissal = pinned(assessment.segments[0].location)
        const incomplete = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal }]
        })
        assert.isEmpty(incomplete)
        yield* store.record(target, [{ resolved: example, segments: [], complete: true }])
        const completed = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual(completed(example), { assessment, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("ignores only the unreadable assessment until its scores are replaced", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, example, fail } = yield* fixtures
      const other = yield* resolve({ name: "other" })
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const db = yield* Database
        const update = { ...fail, complete: true }
        yield* store.record(target, [{ resolved: example, ...update }])
        const located = eq(T.segments.startLine, 1)
        yield* db.update(T.segments).set({ startColumn: null }).where(located)
        const unreadable = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.isUndefined(unreadable(example))
        yield* db.update(T.segments).set({ startColumn: 2, compliantProbability: 2 }).where(located)
        yield* store.record(target, [{ resolved: other, ...update }])

        const lookup = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example, other] })
        assert.isUndefined(lookup(example))
        assert.deepEqual(lookup(other), { assessment: fail, complete: true })

        const location = fail.segments[1]?.location
        assert.isDefined(location)
        const dismissals = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal: pinned(location) }]
        })
        assert.isEmpty(dismissals)
        yield* store.record(target, [{ resolved: example, ...update }])
        const replaced = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual(replaced(example), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("dismisses only the exact range when two violations start together", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, example } = yield* fixtures
      const assessment = yield* pipe(
        {
          segments: [
            { location: "1:1-1:3", scores: TestScores.make(1, 0.1) },
            { location: "1:1-1:4", scores: TestScores.make(1, 0.1) }
          ]
        },
        S.decodeEffect(Assessment.Assessment)
      )
      const reason = Reason.make("Only the longer range")
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        yield* store.record(target, [{ resolved: example, ...assessment, complete: true }])
        const dismissal = pinned(assessment.segments[1]?.location, reason)
        const accepted = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal: pinned(undefined, reason) }, { dismissal }]
        })
        assert.deepEqual(accepted, [{ dismissal }])
        const lookup = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.sameDeepMembers(
          [...(lookup(example)?.assessment.segments ?? [])],
          [assessment.segments[0], { ...assessment.segments[1], dismissed: reason }]
        )
      }).pipe(Effect.provide(state))
    })
  )

  it.effect(
    "ignores a dismissal while the subject or assertion is uncertain and restores it when the threshold changes back",
    () =>
      Effect.gen(function* () {
        const state = yield* TestDatabase.store
        const { target, example, pinned } = yield* fixtures
        const assessment = yield* pipe(
          { segments: [{ location: "2:1-4:5", scores: TestScores.make(0.6, 0.1) }] },
          S.decodeEffect(Assessment.Assessment)
        )
        yield* Effect.gen(function* () {
          const store = yield* AssessmentStore.AssessmentStore
          yield* store.record(target, [{ resolved: example, ...assessment, complete: true }])
          yield* store.dismiss({
            model: target.model,
            threshold: Threshold.defaultThreshold,
            candidates: [{ dismissal: pinned(assessment.segments[0].location) }]
          })
          for (const range of [
            [0.1, 0.5],
            [0.5, 0.7]
          ] as const) {
            const uncertain = yield* pipe(range, S.decodeEffect(Threshold.Threshold))
            const lookup = yield* store.lookup({ target, threshold: uncertain, traits: [example] })
            assert.deepEqual(lookup(example), { assessment, complete: true })
          }
          const restored = (yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] }))(
            example
          )
          assert.strictEqual(restored?.assessment.segments[0].dismissed, "Encoded")
        }).pipe(Effect.provide(state))
      })
  )

  it.effect("saves a dismissal against the versions it was reported for, and reads it only while it applies", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, other, changed, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const location = fail.segments[1]?.location
        assert.isDefined(location)
        const dismissal = pinned(location)
        const missing = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal }]
        })
        assert.isEmpty(missing)
        yield* store.record(target, [{ resolved: example, ...fail, complete: true }])
        const stale = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [
            { dismissal: { ...dismissal, file: { path, digest: changed } } },
            { dismissal: { ...dismissal, trait: { ...dismissal.trait, digest: changed } } },
            { dismissal: { ...dismissal, trait: { ...dismissal.trait, path: "moved.trait.md" } } }
          ]
        })
        assert.isEmpty(stale)
        const switched = yield* store.dismiss({
          model: other,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal }]
        })
        assert.isEmpty(switched)
        const undismissed = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual(undismissed(example), { assessment: fail, complete: true })

        const accepted = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [
            { id: 1, dismissal: { ...dismissal, file: { path, digest: changed } } },
            { id: 2, dismissal },
            { id: 3, dismissal }
          ]
        })
        assert.deepEqual(
          Array.map(accepted, ({ id }) => id),
          [2]
        )
        const repeated = yield* store.dismiss({
          model: target.model,
          threshold: Threshold.defaultThreshold,
          candidates: [{ dismissal }]
        })
        assert.isEmpty(repeated)
        const dismissed = yield* store.lookup({ target, threshold: Threshold.defaultThreshold, traits: [example] })
        assert.deepEqual<unknown>(dismissed(example)?.assessment.segments, [
          fail.segments[0],
          { ...fail.segments[1], dismissed: "Encoded" }
        ])
        const lenient = yield* pipe([0.2, 0.3] as const, S.decodeEffect(Threshold.Threshold))
        const lookup = yield* store.lookup({ target, threshold: lenient, traits: [example] })
        assert.deepEqual(lookup(example), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )
})
