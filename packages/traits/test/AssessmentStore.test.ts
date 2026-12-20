import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { eq } from "drizzle-orm"
import { Array, Effect, FileSystem, Layer, pipe, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Assessment from "../Assessment/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import { Database } from "../Database/index.ts"
import { Threshold, defaultThreshold as threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import * as Digest from "../util/Digest.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestTrait from "./TestTrait.ts"

const path = WorkspacePath.make("src/index.ts")
const resolve = (fields: Partial<typeof Trait.Trait.Encoded>) =>
  S.decodeEffect(Trait.Trait)({ name: "example", purpose: "Example", assertion: "Check this.", ...fields }).pipe(
    Effect.flatMap(TestTrait.resolve)
  )
const fixtures = Effect.gen(function* () {
  const model = yield* S.decodeEffect(DecisionModelFromString)("openrouter/vendor/example")
  const other = yield* S.decodeEffect(DecisionModelFromString)("openai/example")
  const digest = yield* Digest.fromJson(S.String)("content")
  const changed = yield* Digest.fromJson(S.String)("changed")
  const example = yield* resolve({})
  const revised = yield* resolve({ assertion: "Check that." })
  const dynamic = yield* resolve({ name: "dynamic", prelude: "Find callers." })
  const fail = yield* S.decodeEffect(Assessment.Assessment)({
    segments: [
      { applicability: 1, adherence: 0.9 },
      { location: "1:2-2:3", applicability: 1, adherence: 0.4 }
    ]
  })
  const pinned = (location: Assessment.Dispute["location"], reason = Assessment.DisputeReason.make("Encoded")) => ({
    file: { path, digest },
    trait: example.file,
    dispute: { path, trait: example.trait.name, ...(location === undefined ? {} : { location }), reason }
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
        assert.isUndefined((yield* store.lookup(target, threshold, [example]))(example))
        yield* store.record(target, [
          { resolved: example, update: { ...fail, complete: true } },
          { resolved: dynamic, update: { ...fail, complete: true } }
        ])
        assert.deepEqual((yield* store.lookup(target, threshold, [example]))(example), {
          assessment: fail,
          complete: true
        })
        assert.isUndefined(
          (yield* store.lookup({ ...target, file: { path, digest: changed } }, threshold, [example]))(example)
        )
        assert.isUndefined((yield* store.lookup(target, threshold, [revised]))(revised))
        const moved = { ...example, file: { ...example.file, path: "other/example.trait.md" } }
        assert.isUndefined((yield* store.lookup(target, threshold, [moved]))(moved))
        assert.isUndefined((yield* store.lookup(target, threshold, [dynamic]))(dynamic))
        assert.isUndefined(
          (yield* store.lookup(
            { ...target, file: { ...target.file, path: WorkspacePath.make("src/other.ts") } },
            threshold,
            [example]
          ))(example)
        )
        assert.isUndefined((yield* store.lookup({ ...target, model: other }, threshold, [example]))(example))
        const rows = yield* TestDatabase.assessments
        assert.lengthOf(rows, 1)

        yield* store.record({ model: other, file: { path, digest: changed } }, [
          { resolved: revised, update: { ...fail, complete: true } }
        ])
        assert.deepEqual((yield* store.lookup(target, threshold, [example]))(example), {
          assessment: fail,
          complete: true
        })
        assert.deepEqual(
          (yield* store.lookup({ model: other, file: { path, digest: changed } }, threshold, [revised]))(revised),
          {
            assessment: fail,
            complete: true
          }
        )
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
          { resolved: example, update },
          { resolved: revised, update }
        ])
        const moved = { ...example, file: { ...example.file, path: "other/example.trait.md" } }
        const lookup = yield* store.lookup(target, threshold, [revised, moved])
        assert.isUndefined(lookup(example))
        assert.isUndefined(lookup(moved))
        assert.deepEqual(lookup(revised), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("keeps a dispute when a late evaluation reports the same scores", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const segment = fail.segments[1]!
        const entry = { resolved: example, update: { segments: [segment], complete: true } }
        const dispute = pinned(segment.location)
        yield* store.record(target, [entry])
        yield* store.dispute(target.model, threshold, [dispute])
        yield* store.record(target, [entry])
        const saved = (yield* store.lookup(target, threshold, [example]))(example)
        assert.strictEqual(saved?.assessment.segments[0]?.disputed, dispute.dispute.reason)

        const changed = yield* S.decodeEffect(Assessment.Assessment)({
          segments: [{ location: "1:2-2:3", applicability: 1, adherence: 0.3 }]
        })
        yield* store.record(target, [{ resolved: example, update: { ...changed, complete: true } }])
        const updated = (yield* store.lookup(target, threshold, [example]))(example)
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
        yield* store.record(target, [{ resolved: example, update }])
        assert.deepEqual((yield* store.lookup(target, threshold, [example]))(example), { assessment, complete: false })
        const dispute = pinned(assessment.segments[0].location)
        const incomplete = yield* store.dispute(target.model, threshold, [dispute])
        assert.isEmpty(incomplete)
        yield* store.record(target, [{ resolved: example, update: { segments: [], complete: true } }])
        assert.deepEqual((yield* store.lookup(target, threshold, [example]))(example), { assessment, complete: true })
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
        yield* store.record(target, [{ resolved: example, update }])
        const located = eq(T.segments.startLine, 1)
        yield* db.update(T.segments).set({ startColumn: null }).where(located)
        assert.isUndefined((yield* store.lookup(target, threshold, [example]))(example))
        yield* db.update(T.segments).set({ startColumn: 2, applicability: 2 }).where(located)
        yield* store.record(target, [{ resolved: other, update }])

        const lookup = yield* store.lookup(target, threshold, [example, other])
        assert.isUndefined(lookup(example))
        assert.deepEqual(lookup(other), { assessment: fail, complete: true })

        const location = fail.segments[1]?.location
        assert.isDefined(location)
        const disputes = yield* store.dispute(target.model, threshold, [pinned(location)])
        assert.isEmpty(disputes)
        yield* store.record(target, [{ resolved: example, update }])
        assert.deepEqual((yield* store.lookup(target, threshold, [example]))(example), {
          assessment: fail,
          complete: true
        })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("disputes only the exact range when two violations start together", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, example } = yield* fixtures
      const assessment = yield* S.decodeEffect(Assessment.Assessment)({
        segments: [
          { location: "1:1-1:3", applicability: 1, adherence: 0.1 },
          { location: "1:1-1:4", applicability: 1, adherence: 0.1 }
        ]
      })
      const reason = Assessment.DisputeReason.make("Only the longer range")
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        yield* store.record(target, [{ resolved: example, update: { ...assessment, complete: true } }])
        const dispute = pinned(assessment.segments[1]?.location, reason)
        const accepted = yield* store.dispute(target.model, threshold, [pinned(undefined, reason), dispute])
        assert.deepEqual(accepted, [dispute])
        const lookup = yield* store.lookup(target, threshold, [example])
        assert.sameDeepMembers(
          [...(lookup(example)?.assessment.segments ?? [])],
          [assessment.segments[0], { ...assessment.segments[1], disputed: reason }]
        )
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("saves a dispute against the versions it was reported for, and reads it only while it applies", () =>
    Effect.gen(function* () {
      const state = yield* TestDatabase.store
      const { pinned, target, other, changed, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const store = yield* AssessmentStore.AssessmentStore
        const location = fail.segments[1]?.location
        assert.isDefined(location)
        const dispute = pinned(location)
        const missing = yield* store.dispute(target.model, threshold, [dispute])
        assert.isEmpty(missing)
        yield* store.record(target, [{ resolved: example, update: { ...fail, complete: true } }])
        const stale = yield* store.dispute(target.model, threshold, [
          { ...dispute, file: { path, digest: changed } },
          { ...dispute, trait: { ...dispute.trait, digest: changed } },
          { ...dispute, trait: { ...dispute.trait, path: "moved.trait.md" } }
        ])
        assert.isEmpty(stale)
        const switched = yield* store.dispute(other, threshold, [dispute])
        assert.isEmpty(switched)
        assert.deepEqual((yield* store.lookup(target, threshold, [example]))(example), {
          assessment: fail,
          complete: true
        })

        const accepted = yield* store.dispute(target.model, threshold, [
          { ...dispute, id: 1, file: { path, digest: changed } },
          { ...dispute, id: 2 },
          { ...dispute, id: 3 }
        ])
        assert.deepEqual(
          Array.map(accepted, ({ id }) => id),
          [2]
        )
        const repeated = yield* store.dispute(target.model, threshold, [dispute])
        assert.isEmpty(repeated)
        assert.deepEqual<unknown>((yield* store.lookup(target, threshold, [example]))(example)?.assessment.segments, [
          fail.segments[0],
          { ...fail.segments[1], disputed: "Encoded" }
        ])
        const lenient = yield* pipe([0.2, 0.3] as const, S.decodeEffect(Threshold))
        assert.deepEqual((yield* store.lookup(target, lenient, [example]))(example), {
          assessment: fail,
          complete: true
        })
      }).pipe(Effect.provide(state))
    })
  )
})
