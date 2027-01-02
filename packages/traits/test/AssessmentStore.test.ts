import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { flow, pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"

import { applyDismissal, AssessmentStore, scoresFromProbabilities } from "../Assessment/index.ts"
import * as Database from "../Database/index.ts"
import { ModelReferenceFromString } from "../Provider/index.ts"
import { Threshold, Input, Offset, Reason } from "../schema/index.ts"
import * as Segment from "../Segmentation/Segment.ts"
import * as Trait from "../Trait/index.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestTrait from "./TestTrait.ts"

const resolve = (fields: Partial<typeof Trait.Trait.Encoded>) =>
  pipe(
    { name: "example", purpose: "Example", assertion: "Check this.", ...fields },
    S.decodeEffect(Trait.Trait),
    Effect.flatMap(TestTrait.resolve),
    Effect.map((resolved) => resolved.pin)
  )
const pin = (path: string, content: string) =>
  pipe(
    { path, content },
    S.decodeEffect(Input),
    Effect.flatMap((input) => Segment.pin({ input }))
  )
const fixtures = Effect.gen(function* () {
  const model = yield* pipe("openrouter/vendor/example", S.decodeEffect(ModelReferenceFromString))
  const other = yield* pipe("openai/example", S.decodeEffect(ModelReferenceFromString))
  const segment = yield* pin("src/index.ts", "content")
  const changed = yield* pin("src/index.ts", "changed")
  const moved = yield* pin("src/other.ts", "content")
  const example = yield* resolve({})
  const revised = yield* resolve({ assertion: "Check that." })
  const scores = flow(TestScores.probabilities, scoresFromProbabilities)
  const pass = yield* scores(1, 0.9)
  const suspicious = yield* scores(1, 0.4)
  const borderline = yield* scores(0.6, 0.1)
  const worse = yield* scores(1, 0.3)
  const lookup = (options: { readonly by?: typeof model } = {}) =>
    AssessmentStore.lookup({
      model: options.by ?? model,
      segments: [segment, changed, moved],
      criteria: [example.digest, revised.digest]
    })
  return { model, other, segment, changed, moved, example, revised, lookup, pass, suspicious, borderline, worse }
})
layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("AssessmentStore", (it) => {
  it.effect("pins a segment by its path and the digest of its text, wherever in the file the text is", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "one\ntwo\none\n" }, S.decodeEffect(Input))
      const other = yield* pipe({ path: "b.ts", content: "one\n" }, S.decodeEffect(Input))
      const line = (from: Input, start: number) =>
        Segment.pin(Segment.fromInput(from, { start: Offset.make(start), end: Offset.make(start + 4) }))
      const first = yield* line(input, 0)
      const second = yield* line(input, 4)
      const third = yield* line(input, 8)
      const elsewhere = yield* line(other, 0)
      assert.deepEqual(first, third)
      assert.notStrictEqual(first.digest, second.digest)
      assert.deepEqual(elsewhere, { path: "b.ts", digest: first.digest })
    })
  )

  it.effect("finds a saved decision only for the same model, segment and criteria", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      const { model, other, segment, changed, moved, example, revised, lookup, pass, suspicious } = yield* fixtures
      yield* Effect.gen(function* () {
        const empty = yield* lookup()
        assert.isUndefined(empty(segment, example.digest))
        yield* AssessmentStore.record(model, [{ segment, criteria: example.digest, scores: suspicious }])
        const saved = yield* lookup()
        assert.deepEqual(saved(segment, example.digest), { scores: suspicious })
        assert.isUndefined(saved(changed, example.digest))
        assert.isUndefined(saved(moved, example.digest))
        assert.isUndefined(saved(segment, revised.digest))
        const filtered = yield* resolve({ path: ["src/**"] })
        assert.deepEqual(filtered, example)
        const illustrated = yield* resolve({ body: "Examples." })
        assert.notDeepEqual(illustrated, example)
        const otherModel = yield* lookup({ by: other })
        assert.isUndefined(otherModel(segment, example.digest))

        yield* AssessmentStore.record(other, [{ segment: changed, criteria: revised.digest, scores: pass }])
        yield* AssessmentStore.record(model, [{ segment, criteria: example.digest, scores: pass }])
        const replaced = yield* lookup()
        assert.deepEqual(replaced(segment, example.digest), { scores: pass })
        assert.isUndefined(replaced(changed, revised.digest))
        const theirs = yield* lookup({ by: other })
        assert.deepEqual(theirs(changed, revised.digest), { scores: pass })
        const rows = yield* TestDatabase.decisions
        assert.deepEqual(rows, [
          {
            of: { path: "src/index.ts", segment: segment.digest, criteria: example.digest },
            model: "openrouter/vendor/example",
            scores: pass
          },
          {
            of: { path: "src/index.ts", segment: changed.digest, criteria: revised.digest },
            model: "openai/example",
            scores: pass
          }
        ])
        const entries = yield* fs.readDirectory(root)
        assert.sameMembers(entries, ["traits.sqlite"])
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(root)))
    })
  )

  it.effect("reports invalid saved scores on lookup and dismissal", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const { model, segment, example, lookup, suspicious } = yield* fixtures
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* AssessmentStore.record(model, [{ segment, criteria: example.digest, scores: suspicious }])
        yield* db`UPDATE decisions SET conformingProbability = 0, violatingProbability = 0, notApplicableProbability = 0`
        const unreadable = yield* lookup().pipe(Effect.flip)
        assert.strictEqual(unreadable.reason._tag, "InvalidData")
        const failure = yield* AssessmentStore.dismiss({
          model,
          threshold: Threshold.standard,
          segment,
          criteria: example.digest,
          reason: Reason.make("Unreadable")
        }).pipe(Effect.flip)
        assert.strictEqual(failure.reason._tag, "InvalidData")
        yield* AssessmentStore.record(model, [{ segment, criteria: example.digest, scores: suspicious }])
        const replaced = yield* lookup()
        assert.deepEqual(replaced(segment, example.digest), { scores: suspicious })
      }).pipe(Effect.provide(TestDatabase.layerWithMigrations(directory, Array.take(Database.releasedMigrations, 4))))
    })
  )

  it.effect("returns baselines for every model and keeps an earlier dismissal", () =>
    Effect.gen(function* () {
      const { model, other, segment, changed, example, revised, lookup, suspicious } = yield* fixtures
      yield* Effect.gen(function* () {
        yield* AssessmentStore.record(model, [
          { segment, criteria: example.digest, scores: suspicious },
          { segment: changed, criteria: example.digest, scores: suspicious }
        ])
        const dismissed = yield* AssessmentStore.dismiss({
          model,
          threshold: Threshold.standard,
          segment: changed,
          criteria: example.digest,
          reason: Reason.make("Verified")
        })
        assert.isTrue(dismissed)
        const criteria = [example.digest, revised.digest]
        const added = yield* AssessmentStore.baseline([segment, changed], criteria)
        assert.strictEqual(added, 2)
        const again = yield* AssessmentStore.baseline([segment, changed], criteria)
        assert.strictEqual(again, 0)
        const none = yield* AssessmentStore.baseline([], criteria)
        assert.strictEqual(none, 0)
        for (const by of [model, other]) {
          const saved = yield* lookup({ by })
          assert.deepEqual(saved(segment, example.digest), {
            override: { _tag: "Baseline" },
            ...(by === model && { scores: suspicious })
          })
          assert.deepEqual(saved(segment, revised.digest), { override: { _tag: "Baseline" } })
          assert.deepEqual(saved(changed, revised.digest), { override: { _tag: "Baseline" } })
        }
        const saved = yield* lookup()
        assert.deepEqual<unknown>(saved(changed, example.digest), {
          scores: suspicious,
          override: { _tag: "Dismissal", reason: "Verified" }
        })
        const overrides = yield* TestDatabase.overrides
        assert.sameDeepMembers(overrides, [
          { of: { path: "src/index.ts", segment: changed.digest, criteria: example.digest }, reason: "Verified" },
          { of: { path: "src/index.ts", segment: segment.digest, criteria: example.digest } },
          { of: { path: "src/index.ts", segment: segment.digest, criteria: revised.digest } },
          { of: { path: "src/index.ts", segment: changed.digest, criteria: revised.digest } }
        ])
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )

  it.effect("dismisses a suspicion once and applies the reason only while suspicious", () =>
    Effect.gen(function* () {
      const { model, other, segment, changed, example, revised, lookup, pass, borderline } = yield* fixtures
      yield* Effect.gen(function* () {
        const dismiss = (
          options: {
            readonly by?: typeof model
            readonly segment?: typeof segment
            readonly criteria?: typeof example
            readonly reason?: string
          } = {}
        ) =>
          AssessmentStore.dismiss({
            model: options.by ?? model,
            threshold: Threshold.standard,
            segment: options.segment ?? segment,
            criteria: (options.criteria ?? example).digest,
            reason: Reason.make(options.reason ?? "Encoded")
          })
        const missing = yield* dismiss()
        assert.isFalse(missing)
        yield* AssessmentStore.record(model, [
          { segment, criteria: example.digest, scores: borderline },
          { segment: changed, criteria: example.digest, scores: pass }
        ])
        const otherSegment = yield* dismiss({ segment: changed })
        assert.isFalse(otherSegment)
        const otherCriteria = yield* dismiss({ criteria: revised })
        assert.isFalse(otherCriteria)
        const otherModel = yield* dismiss({ by: other })
        assert.isFalse(otherModel)
        const undismissed = yield* lookup()
        assert.deepEqual(undismissed(segment, example.digest), { scores: borderline })

        const accepted = yield* dismiss()
        assert.isTrue(accepted)
        const repeated = yield* dismiss({ reason: "Second" })
        assert.isFalse(repeated)
        const dismissed = yield* lookup()
        assert.deepEqual<unknown>(dismissed(segment, example.digest), {
          scores: borderline,
          override: { _tag: "Dismissal", reason: "Encoded" }
        })
        const assessment = { scores: borderline }
        const reason = Reason.make("Encoded")
        assert.deepEqual(applyDismissal({ threshold: Threshold.standard, segment: assessment, reason }), {
          ...assessment,
          dismissed: reason
        })
        for (const range of [
          [0.1, 0.5],
          [0.5, 0.7]
        ] as const) {
          const uncertain = yield* pipe(range, S.decodeEffect(Threshold.Threshold))
          assert.deepEqual(applyDismissal({ threshold: uncertain, segment: assessment, reason }), assessment)
        }
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )

  it.effect("keeps a dismissal when the segment is decided again, by the same model or another", () =>
    Effect.gen(function* () {
      const { model, other, segment, example, lookup, pass, suspicious, worse } = yield* fixtures
      yield* Effect.gen(function* () {
        yield* AssessmentStore.record(model, [{ segment, criteria: example.digest, scores: suspicious }])
        yield* AssessmentStore.dismiss({
          model,
          threshold: Threshold.standard,
          segment,
          criteria: example.digest,
          reason: Reason.make("Verified")
        })
        yield* AssessmentStore.record(model, [{ segment, criteria: example.digest, scores: worse }])
        const rescored = yield* lookup()
        assert.deepEqual<unknown>(rescored(segment, example.digest), {
          scores: worse,
          override: { _tag: "Dismissal", reason: "Verified" }
        })
        const undecided = yield* lookup({ by: other })
        assert.deepEqual<unknown>(undecided(segment, example.digest), {
          override: { _tag: "Dismissal", reason: "Verified" }
        })
        yield* AssessmentStore.record(other, [{ segment, criteria: example.digest, scores: suspicious }])
        const theirs = yield* lookup({ by: other })
        assert.deepEqual<unknown>(theirs(segment, example.digest), {
          scores: suspicious,
          override: { _tag: "Dismissal", reason: "Verified" }
        })
        yield* AssessmentStore.record(other, [{ segment, criteria: example.digest, scores: pass }])
        const passing = yield* lookup({ by: other })
        assert.deepEqual<unknown>(passing(segment, example.digest), {
          scores: pass,
          override: { _tag: "Dismissal", reason: "Verified" }
        })
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )
})
