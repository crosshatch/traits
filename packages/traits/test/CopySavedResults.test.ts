import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import * as String from "effect/String"

import * as Database from "../Database/index.ts"
import { copySavedResults, LocalDatabase } from "../Local/index.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

const segments: Record<string, string> = {
  "remote.ts": String.repeat("a", 64),
  "shared.ts": String.repeat("b", 64),
  "local.ts": String.repeat("c", 64)
}
const pins = (path: keyof typeof segments) =>
  ({ path, segment: segments[path]!, criteria: String.repeat("1", 64) }) satisfies TestDatabase.Pins
const saved = ({
  path,
  model,
  probability
}: {
  readonly path: keyof typeof segments
  readonly model: string
  readonly probability: number
}) => ({ of: pins(path), model, scores: TestScores.make(1, probability) }) satisfies TestDatabase.SavedDecision

layer(Layer.mergeAll(NodeServices.layer, TestUserDirectories.layer))("copySavedResults", (it) => {
  it.effect("copies passes across a page boundary and counts each only once", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const source = Context.get(state, SqlClient.SqlClient)
      const overrides = Array.makeBy(501, (index) => ({ of: { ...pins("remote.ts"), path: `file-${index}.ts` } }))
      yield* TestDatabase.seed({ overrides }).pipe(Effect.provide(state))
      yield* Effect.gen(function* () {
        const added = yield* copySavedResults(source)
        assert.strictEqual(added, overrides.length)
        const copied = yield* TestDatabase.overrides
        assert.sameDeepMembers(copied, overrides)
        const repeated = yield* copySavedResults(source)
        assert.strictEqual(repeated, 0)
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )

  it.effect("upgrades disposable downloads without keeping recovery copies", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      for (const expected of [1, 0]) {
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* Effect.gen(function* () {
          const db = yield* SqlClient.SqlClient
          yield* db`INSERT INTO models ${db.insert({ id: 1, provider: "openai", model: "test" })}`
          yield* db`INSERT INTO comparisons ${db.insert({
            model: 1,
            first: String.repeat("0", 64),
            second: String.repeat("1", 64),
            relation: "distinct",
            probability: 1
          })}`
        }).pipe(Effect.provide(TestDatabase.layerWithMigrations(directory, Array.take(Database.releasedMigrations, 1))))
        const source = yield* Layer.build(LocalDatabase.layerFromDirectory(directory, { backup: false })).pipe(
          Effect.map(Context.get(SqlClient.SqlClient))
        )
        const added = yield* copySavedResults(source)
        assert.strictEqual(added, expected)
        const backup = yield* Database.backupPath(path.join(directory, Database.filename))
        const exists = yield* fs.exists(backup)
        assert.isFalse(exists)
      }
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )

  it.effect("saves a shared model once across decisions and comparisons", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const source = Context.get(state, SqlClient.SqlClient)
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db`INSERT INTO models ${db.insert({ id: 1, provider: "openai", model: "gpt" })}`
        const first = String.repeat("0", 64)
        const second = String.repeat("1", 64)
        yield* db`INSERT INTO segments ${db.insert({ id: 1, digest: first, path: "a.ts" })}`
        yield* db`INSERT INTO criteria ${db.insert({ id: 1, digest: second })}`
        yield* db`INSERT INTO decisions ${db.insert({
          segment: 1,
          criteria: 1,
          model: 1,
          conformingProbability: 1,
          violatingProbability: 0,
          notApplicableProbability: 0
        })}`
        yield* db`INSERT INTO comparisons ${db.insert({ model: 1, first, second, relation: "distinct", probability: 1 })}`
      }).pipe(Effect.provide(state))
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db.unsafe(
          "CREATE TEMP TRIGGER reject_repeat BEFORE UPDATE ON models BEGIN SELECT RAISE(ABORT, 'repeated model upsert'); END"
        )
        const added = yield* copySavedResults(source)
        assert.strictEqual(added, 2)
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )

  it.effect("remaps comparison models and preserves both incoming and local dismissals", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const source = Context.get(state, SqlClient.SqlClient)
      const comparison = {
        first: String.repeat("0", 64),
        second: String.repeat("1", 64),
        relation: "overlap",
        probability: 0.9
      } as const
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db`INSERT INTO models ${db.insert({ id: 1, provider: "openai", model: "gpt" })}`
        yield* db`INSERT INTO comparisons ${db.insert([
          { ...comparison, model: 1, dismissed: "From CI" },
          { ...comparison, model: 1, second: String.repeat("2", 64), dismissed: null }
        ])}`
      }).pipe(Effect.provide(state))
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db`INSERT INTO models ${db.insert([
          { id: 1, provider: "openai", model: "other" },
          { id: 2, provider: "openai", model: "gpt" }
        ])}`
        yield* db`INSERT INTO comparisons ${db.insert({
          ...comparison,
          model: 2,
          second: String.repeat("2", 64),
          dismissed: "Local"
        })}`
        const copies = yield* copySavedResults(source)
        assert.strictEqual(copies, 1)
        const repeated = yield* copySavedResults(source)
        assert.strictEqual(repeated, 0)
        const rows = yield* db`SELECT model, dismissed FROM comparisons ORDER BY second`
        assert.deepEqual(rows, [
          { model: 2, dismissed: "From CI" },
          { model: 2, dismissed: "Local" }
        ])
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )

  it.effect("adds what the current database lacks under its own IDs and keeps what it already holds", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const source = Context.get(state, SqlClient.SqlClient)
      const shared = saved({ path: "shared.ts", model: "openai/gpt", probability: 0.9 })
      const remote = [
        saved({ path: "remote.ts", model: "openai/other", probability: 0.3 }),
        saved({ path: "remote.ts", model: "openai/gpt", probability: 0.4 }),
        shared
      ]
      yield* TestDatabase.seed({ decisions: remote }).pipe(Effect.provide(state))
      const local = [
        saved({ path: "local.ts", model: "openai/gpt", probability: 0.1 }),
        saved({ path: "shared.ts", model: "openai/gpt", probability: 0.2 })
      ]
      const dismissal = { of: pins("local.ts"), reason: "Verified" } satisfies TestDatabase.SavedOverride
      yield* Effect.gen(function* () {
        yield* TestDatabase.seed({ decisions: local, overrides: [dismissal] })
        const added = yield* copySavedResults(source)
        assert.strictEqual(added, 2)
        const merged = yield* TestDatabase.decisions
        assert.sameDeepMembers(merged, [...local, remote[0], remote[1]])
        const again = yield* copySavedResults(source)
        assert.strictEqual(again, 0)
        const unchanged = yield* TestDatabase.decisions
        assert.deepEqual(unchanged, merged)
        yield* TestDatabase.seed({
          decisions: remote,
          overrides: [{ of: pins("shared.ts") }, { of: pins("local.ts") }]
        }).pipe(Effect.provide(state))
        const passed = yield* copySavedResults(source)
        assert.strictEqual(passed, 1)
        const overrides = yield* TestDatabase.overrides
        assert.sameDeepMembers(overrides, [dismissal, { of: pins("shared.ts") }])
        const kept = yield* TestDatabase.decisions
        assert.deepEqual(kept, merged)
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )
})
