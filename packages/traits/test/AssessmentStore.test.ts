import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import { eq } from "drizzle-orm"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Assessment from "../Assessment/index.ts"
import { Database } from "../Database/index.ts"
import { ModelReferenceFromString } from "../Provider/index.ts"
import { FindingId } from "../Report/index.ts"
import { Dismissal } from "../Review/index.ts"
import { Threshold, Digest, type PositionRange, Reason, WorkspacePath } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestTrait from "./TestTrait.ts"

const path = WorkspacePath.make("src/index.ts")
const assessed = <A>(saved: A | "baselined" | undefined) => (saved === "baselined" ? undefined : saved)
const resolve = (fields: Partial<typeof Trait.Trait.Encoded>) =>
  pipe(
    { name: "example", purpose: "Example", assertion: "Check this.", ...fields },
    S.decodeEffect(Trait.Trait),
    Effect.flatMap(TestTrait.resolve)
  )
const fixtures = Effect.gen(function* () {
  const model = yield* pipe("openrouter/vendor/example", S.decodeEffect(ModelReferenceFromString))
  const other = yield* pipe("openai/example", S.decodeEffect(ModelReferenceFromString))
  const digest = yield* pipe("content", Digest.fromJson(S.String))
  const changed = yield* pipe("changed", Digest.fromJson(S.String))
  const example = yield* resolve({})
  const revised = yield* resolve({ assertion: "Check that." })
  const dynamic = yield* resolve({ name: "dynamic", prelude: "Find callers." })
  const fail = yield* pipe(
    { segments: [{ scores: TestScores.make(1, 0.9) }, { location: "1:2-2:3", scores: TestScores.make(1, 0.4) }] },
    S.decodeEffect(Assessment.Assessment)
  )
  const pinned = (location: PositionRange.PositionRange | undefined, reason = Reason.make("Encoded")) => ({
    file: { path, digest },
    trait: example.pin,
    value: { ...(location === undefined ? {} : { location }), reason }
  })
  const dismiss = (dismissal: Assessment.PinnedAssessment<Assessment.Dismissal>, by = model) =>
    Dismissal.save({
      model: by,
      threshold: Threshold.standard,
      proposals: [{ findingId: FindingId.make(1), dismissal }]
    }).pipe(Effect.map((accepted) => accepted.length === 1))
  return { dismiss, pinned, target: { model, file: { path, digest } }, other, changed, example, revised, dynamic, fail }
})

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("AssessmentStore", (it) => {
  it.effect("finds a saved assessment only for the same model, file and trait criteria", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      const { target, other, changed, example, revised, dynamic, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const empty = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.isUndefined(empty(example))
        yield* Assessment.AssessmentStore.record(target, [
          { resolved: example, ...fail, complete: true },
          { resolved: dynamic, ...fail, complete: true }
        ])
        const saved = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(saved(example), { assessment: fail, complete: true })
        const filtered = yield* resolve({ path: ["src/**"] })
        assert.deepEqual(filtered.pin, example.pin)
        const illustrated = yield* resolve({ body: "Examples." })
        assert.notDeepEqual(illustrated.pin, example.pin)
        const sameCriteria = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [filtered, illustrated]
        })
        assert.deepEqual(sameCriteria(filtered), { assessment: fail, complete: true })
        assert.isUndefined(sameCriteria(illustrated))
        const changedFile = yield* Assessment.AssessmentStore.lookup({
          target: { ...target, file: { path, digest: changed } },
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.isUndefined(changedFile(example))
        const revisedTrait = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [revised]
        })
        assert.isUndefined(revisedTrait(revised))
        const moved = { ...example, pin: { ...example.pin, path: "other.traits/example.md" } }
        const movedTrait = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [moved]
        })
        assert.deepEqual(movedTrait(moved), { assessment: fail, complete: true })
        const dynamicTrait = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [dynamic]
        })
        assert.isUndefined(dynamicTrait(dynamic))
        const otherPath = yield* Assessment.AssessmentStore.lookup({
          target: { ...target, file: { ...target.file, path: WorkspacePath.make("src/other.ts") } },
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.isUndefined(otherPath(example))
        const otherModel = yield* Assessment.AssessmentStore.lookup({
          target: { ...target, model: other },
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.isUndefined(otherModel(example))
        const rows = yield* TestDatabase.assessments
        assert.lengthOf(rows, 1)

        yield* Assessment.AssessmentStore.record({ model: other, file: { path, digest: changed } }, [
          { resolved: revised, ...fail, complete: true }
        ])
        const kept = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(kept(example), { assessment: fail, complete: true })
        const replaced = yield* Assessment.AssessmentStore.lookup({
          target: { model: other, file: { path, digest: changed } },
          threshold: Threshold.standard,
          traits: [revised]
        })
        assert.deepEqual(replaced(revised), { assessment: fail, complete: true })
        const entries = yield* fs.readDirectory(root)
        assert.sameMembers(entries, ["traits.sqlite"])
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(root)))
    })
  )

  it.effect("loads only the requested trait revisions for an unchanged file", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { target, example, revised, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const update = { ...fail, complete: true }
        yield* Assessment.AssessmentStore.record(target, [
          { resolved: example, ...update },
          { resolved: revised, ...update }
        ])
        const lookup = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [revised]
        })
        assert.isUndefined(lookup(example))
        assert.deepEqual(lookup(revised), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("keeps a dismissal when a late check reports the same scores", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { dismiss, pinned, target, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const segment = fail.segments[1]!
        const entry = { resolved: example, segments: [segment], complete: true }
        const dismissal = pinned(segment.location)
        yield* Assessment.AssessmentStore.record(target, [entry])
        yield* dismiss(dismissal)
        yield* Assessment.AssessmentStore.record(target, [entry])
        const saved = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.strictEqual(assessed(saved(example))?.assessment.segments[0]?.dismissed, dismissal.value.reason)

        const changed = yield* pipe(
          { segments: [{ location: "1:2-2:3", scores: TestScores.make(1, 0.3) }] },
          S.decodeEffect(Assessment.Assessment)
        )
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...changed, complete: true }])
        const updated = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(assessed(updated(example))?.assessment, changed)
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("returns partial results and keeps them when a final write adds no segments", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { dismiss, pinned, target, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const assessment: Assessment.Assessment = { segments: [fail.segments[1]!] }
        yield* Assessment.AssessmentStore.record(target, [
          {
            resolved: example,
            ...assessment,
            complete: false
          }
        ])
        const partial = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(partial(example), { assessment, complete: false })
        const incomplete = yield* dismiss(pinned(assessment.segments[0].location))
        assert.isFalse(incomplete)
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, segments: [], complete: true }])
        const completed = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(completed(example), { assessment, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("ignores only the unreadable assessment until its scores are replaced", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { dismiss, pinned, target, example, fail } = yield* fixtures
      const other = yield* resolve({ name: "other", assertion: "Check the other." })
      yield* Effect.gen(function* () {
        const db = yield* Database
        const update = { ...fail, complete: true }
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...update }])
        const located = eq(T.segments.startLine, 1)
        yield* db.update(T.segments).set({ startColumn: null }).where(located)
        const unreadable = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.isUndefined(unreadable(example))
        yield* db.update(T.segments).set({ startColumn: 2, conformingProbability: 2 }).where(located)
        yield* Assessment.AssessmentStore.record(target, [{ resolved: other, ...update }])

        const lookup = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example, other]
        })
        assert.isUndefined(lookup(example))
        assert.deepEqual(lookup(other), { assessment: fail, complete: true })

        const location = fail.segments[1]?.location
        assert.isDefined(location)
        const applied = yield* dismiss(pinned(location))
        assert.isFalse(applied)
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...update }])
        const replaced = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(replaced(example), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("dismisses only the exact range when two suspicions start together", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { dismiss, pinned, target, example } = yield* fixtures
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
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...assessment, complete: true }])
        const dismissal = pinned(assessment.segments[1]?.location, reason)
        const absent = yield* dismiss(pinned(undefined, reason))
        assert.isFalse(absent)
        const accepted = yield* dismiss(dismissal)
        assert.isTrue(accepted)
        const lookup = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.sameDeepMembers(
          [...(assessed(lookup(example))?.assessment.segments ?? [])],
          [assessment.segments[0], { ...assessment.segments[1], dismissed: reason }]
        )
      }).pipe(Effect.provide(state))
    })
  )

  it.effect(
    "ignores a dismissal while the subject or assertion is uncertain and restores it when the threshold changes back",
    () =>
      Effect.gen(function* () {
        const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
        const { target, example, pinned, dismiss } = yield* fixtures
        const assessment = yield* pipe(
          { segments: [{ location: "2:1-4:5", scores: TestScores.make(0.6, 0.1) }] },
          S.decodeEffect(Assessment.Assessment)
        )
        yield* Effect.gen(function* () {
          yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...assessment, complete: true }])
          yield* dismiss(pinned(assessment.segments[0].location))
          for (const range of [
            [0.1, 0.5],
            [0.5, 0.7]
          ] as const) {
            const uncertain = yield* pipe(range, S.decodeEffect(Threshold.Threshold))
            const lookup = yield* Assessment.AssessmentStore.lookup({ target, threshold: uncertain, traits: [example] })
            assert.deepEqual(lookup(example), { assessment, complete: true })
          }
          const restored = yield* Assessment.AssessmentStore.lookup({
            target,
            threshold: Threshold.standard,
            traits: [example]
          })
          assert.strictEqual(assessed(restored(example))?.assessment.segments[0].dismissed, "Encoded")
        }).pipe(Effect.provide(state))
      })
  )

  it.effect("rolls back the first dismissal if a later proposal fails to save", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { pinned, target, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const db = yield* Database
        const assessment: Assessment.Assessment = {
          segments: [{ scores: fail.segments[1]!.scores }, fail.segments[1]!]
        }
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...assessment, complete: true }])
        const trigger = String.stripMargin(`
        |CREATE TRIGGER reject_second BEFORE UPDATE OF dismissed ON segments
        |WHEN NEW.dismissed = 'Second'
        |BEGIN SELECT RAISE(ABORT, 'second dismissal failed'); END
        `)
        yield* db.$client.unsafe(trigger)
        yield* Dismissal.save({
          model: target.model,
          threshold: Threshold.standard,
          proposals: [
            { findingId: FindingId.make(1), dismissal: pinned(undefined) },
            { findingId: FindingId.make(2), dismissal: pinned(fail.segments[1]!.location, Reason.make("Second")) }
          ]
        }).pipe(Effect.flip)
        const lookup = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(lookup(example), { assessment, complete: true })
      }).pipe(Effect.provide(state))
    })
  )

  it.effect("saves a dismissal against the versions it was reported for, and reads it only while it applies", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const { dismiss, pinned, target, other, changed, example, fail } = yield* fixtures
      yield* Effect.gen(function* () {
        const location = fail.segments[1]?.location
        assert.isDefined(location)
        const dismissal = pinned(location)
        const missing = yield* dismiss(dismissal)
        assert.isFalse(missing)
        yield* Assessment.AssessmentStore.record(target, [{ resolved: example, ...fail, complete: true }])
        const changedFile = yield* dismiss({ ...dismissal, file: { path, digest: changed } })
        assert.isFalse(changedFile)
        const changedTrait = yield* dismiss({ ...dismissal, trait: { ...dismissal.trait, digest: changed } })
        assert.isFalse(changedTrait)
        const wrongModel = yield* dismiss(dismissal, other)
        assert.isFalse(wrongModel)
        const undismissed = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual(undismissed(example), { assessment: fail, complete: true })

        const proposal = { findingId: FindingId.make(2), dismissal }
        const accepted = yield* Dismissal.save({
          model: target.model,
          threshold: Threshold.standard,
          proposals: [
            { findingId: FindingId.make(1), dismissal: { ...dismissal, file: { path, digest: changed } } },
            proposal,
            { findingId: FindingId.make(3), dismissal }
          ]
        })
        assert.deepEqual(accepted, [proposal])
        const repeated = yield* dismiss(dismissal)
        assert.isFalse(repeated)
        const dismissed = yield* Assessment.AssessmentStore.lookup({
          target,
          threshold: Threshold.standard,
          traits: [example]
        })
        assert.deepEqual<unknown>(assessed(dismissed(example))?.assessment.segments, [
          fail.segments[0],
          { ...fail.segments[1], dismissed: "Encoded" }
        ])
        const lenient = yield* pipe([0.2, 0.3] as const, S.decodeEffect(Threshold.Threshold))
        const lookup = yield* Assessment.AssessmentStore.lookup({ target, threshold: lenient, traits: [example] })
        assert.deepEqual(lookup(example), { assessment: fail, complete: true })
      }).pipe(Effect.provide(state))
    })
  )
})
