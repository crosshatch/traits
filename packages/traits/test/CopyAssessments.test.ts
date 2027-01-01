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
import { copyAssessments, LocalDatabase } from "../Local/index.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

const saved = ({
  path,
  model,
  probability
}: {
  readonly path: string
  readonly model: string
  readonly probability: number
}) =>
  ({
    path,
    model,
    fileDigest: String.repeat("0", 64),
    criteriaDigest: String.repeat("1", 64),
    assessment: { segments: [{ scores: TestScores.make(1, probability) }] }
  }) satisfies TestDatabase.SavedAssessment

layer(Layer.mergeAll(NodeServices.layer, TestUserDirectories.layer))("copyAssessments", (it) => {
  it.effect("upgrades disposable downloads without keeping recovery copies", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const row = saved({ path: "a.ts", model: "openai/test", probability: 1 })
      for (const expected of [1, 0]) {
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* TestDatabase.seed([row]).pipe(
          Effect.provide(TestDatabase.layerWithMigrations(directory, Array.take(Database.releasedMigrations, 1)))
        )
        const source = yield* Layer.build(LocalDatabase.layerFromDirectory(directory, { backup: false })).pipe(
          Effect.map(Context.get(SqlClient.SqlClient))
        )
        const added = yield* copyAssessments(source)
        assert.strictEqual(added, expected)
        const backup = yield* Database.backupPath(path.join(directory, Database.filename))
        const exists = yield* fs.exists(backup)
        assert.isFalse(exists)
      }
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )

  it.effect("saves a shared model once across assessments and comparisons", () =>
    Effect.gen(function* () {
      const state = yield* Layer.build(TestDatabase.layerFromTemporaryDirectory)
      const source = Context.get(state, SqlClient.SqlClient)
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db`INSERT INTO models ${db.insert({ id: 1, provider: "openai", model: "gpt" })}`
        const first = String.repeat("0", 64)
        const second = String.repeat("1", 64)
        yield* db`INSERT INTO assessments ${db.insert({
          model: 1,
          path: "a.ts",
          fileDigest: first,
          criteriaDigest: second,
          complete: 0,
          baselined: 1
        })}`
        yield* db`INSERT INTO comparisons ${db.insert({ model: 1, first, second, relation: "distinct", probability: 1 })}`
      }).pipe(Effect.provide(state))
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db.unsafe(
          "CREATE TEMP TRIGGER reject_repeat BEFORE UPDATE ON models BEGIN SELECT RAISE(ABORT, 'repeated model upsert'); END"
        )
        const added = yield* copyAssessments(source)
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
        const copies = yield* copyAssessments(source)
        assert.strictEqual(copies, 1)
        const repeated = yield* copyAssessments(source)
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
      yield* TestDatabase.seed(remote).pipe(Effect.provide(state))
      const own = saved({ path: "local.ts", model: "openai/gpt", probability: 0.1 })
      const held = saved({ path: "shared.ts", model: "openai/gpt", probability: 0.2 })
      const local = [own, held]
      yield* Effect.gen(function* () {
        yield* TestDatabase.seed(local)
        const added = yield* copyAssessments(source)
        assert.strictEqual(added, 2)
        const merged = yield* TestDatabase.assessments
        assert.sameDeepMembers(merged, [...local, remote[0], remote[1]])
        const again = yield* copyAssessments(source)
        assert.strictEqual(again, 0)
        const unchanged = yield* TestDatabase.assessments
        assert.deepEqual(unchanged, merged)
        yield* TestDatabase.seed([{ ...shared, baselined: true }]).pipe(Effect.provide(state))
        const repeated = yield* copyAssessments(source)
        assert.strictEqual(repeated, 0)
        const marked = yield* TestDatabase.assessments
        assert.sameDeepMembers(marked, [own, { ...held, baselined: true }, remote[0], remote[1]])
      }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
    })
  )
})
