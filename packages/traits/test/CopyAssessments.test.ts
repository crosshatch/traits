import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import * as String from "effect/String"

import { copyAssessments } from "../Local/index.ts"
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
  it.effect("saves a shared model once across assessments and comparisons", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const source = yield* fs.makeTempDirectoryScoped()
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
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(source)))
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
      const fs = yield* FileSystem.FileSystem
      const theirs = yield* fs.makeTempDirectoryScoped()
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
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(theirs)))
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
        const copies = yield* copyAssessments(theirs)
        assert.strictEqual(copies, 1)
        const repeated = yield* copyAssessments(theirs)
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
      const fs = yield* FileSystem.FileSystem
      const theirs = yield* fs.makeTempDirectoryScoped()
      const ours = yield* fs.makeTempDirectoryScoped()
      const shared = saved({ path: "shared.ts", model: "openai/gpt", probability: 0.9 })
      const remote = [
        saved({ path: "remote.ts", model: "openai/other", probability: 0.3 }),
        saved({ path: "remote.ts", model: "openai/gpt", probability: 0.4 }),
        shared
      ]
      yield* TestDatabase.seed(remote).pipe(Effect.provide(TestDatabase.layerFromDirectory(theirs)))
      const own = saved({ path: "local.ts", model: "openai/gpt", probability: 0.1 })
      const held = saved({ path: "shared.ts", model: "openai/gpt", probability: 0.2 })
      const local = [own, held]
      yield* Effect.gen(function* () {
        yield* TestDatabase.seed(local)
        const added = yield* copyAssessments(theirs)
        assert.strictEqual(added, 2)
        const merged = yield* TestDatabase.assessments
        assert.sameDeepMembers(merged, [...local, remote[0], remote[1]])
        const again = yield* copyAssessments(theirs)
        assert.strictEqual(again, 0)
        const unchanged = yield* TestDatabase.assessments
        assert.deepEqual(unchanged, merged)
        yield* TestDatabase.seed([{ ...shared, baselined: true }]).pipe(
          Effect.provide(TestDatabase.layerFromDirectory(theirs))
        )
        const repeated = yield* copyAssessments(theirs)
        assert.strictEqual(repeated, 0)
        const marked = yield* TestDatabase.assessments
        assert.sameDeepMembers(marked, [own, { ...held, baselined: true }, remote[0], remote[1]])
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(ours)))
    })
  )
})
