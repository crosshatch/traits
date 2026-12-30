import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"
import * as String from "effect/String"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import { T } from "../Tables/index.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"

layer(NodeServices.layer)("Database", (it) => {
  it.effect("refuses a traits.sqlite that is a symbolic link, leaving its target alone", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const outside = yield* fs.makeTempDirectoryScoped()
      const target = path.join(outside, "other.sqlite")
      yield* fs.symlink(target, path.join(directory, Database.filename))
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.flip)
      assert.strictEqual(error._tag, "DatabaseError")
      assert.deepEqual(error.reason, { _tag: "NotRegularFile", path: path.join(directory, Database.filename) })
      assert.include(error.message, "regular traits.sqlite file")
      const written = yield* fs.exists(target)
      assert.isFalse(written)
    })
  )

  it.effect("preserves the platform error when the database path cannot be inspected", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const denied = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "lstat" })
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(
        Effect.provideService(FileSystem.FileSystem, { ...fs, lstat: () => denied }),
        Effect.flip
      )
      if (error.reason._tag !== "FileSystem") {
        return assert.fail("Expected a filesystem failure")
      }
      assert.strictEqual(error.reason.cause, denied)
    })
  )

  it.effect("says why SQLite refused a query, and keeps the failure it wraps", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        yield* db.$client.unsafe("DROP TABLE assessments")
        const error = yield* db.select().from(T.assessments).pipe(Database.transaction, Effect.flip)
        assert.strictEqual(error._tag, "DatabaseError")
        assert.strictEqual(error.message, "Cannot access the Traits database: no such table: assessments")
        if (error.reason._tag !== "Query") {
          return assert.fail("Expected a query failure")
        }
        assert.strictEqual(error.reason.cause._tag, "EffectDrizzleQueryError")
        const raw = yield* db.$client.unsafe("SELECT * FROM assessments").pipe(Database.attempt, Effect.flip)
        if (raw.reason._tag !== "Query") {
          return assert.fail("Expected a query failure")
        }
        assert.strictEqual(raw.reason.cause._tag, "SqlError")
        const other = yield* Effect.fail("unrelated" as const).pipe(Database.transaction, Effect.flip)
        assert.strictEqual(other, "unrelated")
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
    })
  )

  it.effect("refuses an existing store that lacks current columns, without rewriting it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Database.Database.use((db) => db.$client.unsafe("ALTER TABLE segments DROP COLUMN dismissed")).pipe(
        Effect.provide(TestDatabase.layerFromDirectory(directory))
      )
      const file = path.join(directory, Database.filename)
      const before = yield* fs.readFile(file)
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      if (error.reason._tag !== "SchemaDrift") {
        return assert.fail("Expected schema drift")
      }
      assert.strictEqual(error.reason.path, file)
      assert.deepEqual(error.reason.plan, {
        _tag: "Statements",
        statements: ["ALTER TABLE `segments` ADD `dismissed` text;"]
      })
      assert.include(
        Option.getOrThrow(Array.findFirst(error.reason.expected, String.startsWith("CREATE TABLE `segments`"))),
        "`dismissed` text"
      )
      assert.notInclude(
        Option.getOrThrow(Array.findFirst(error.reason.actual, String.startsWith("CREATE TABLE `segments`"))),
        "dismissed"
      )
      assert.include(error.message, file)
      assert.include(error.message, "ALTER TABLE `segments` ADD `dismissed` text;")
      const after = yield* fs.readFile(file)
      assert.deepEqual(after, before)
    })
  )

  it.effect("reports both schemas when a renamed column leaves no statements to suggest", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Database.Database.use((db) =>
        db.$client.unsafe("ALTER TABLE segments RENAME COLUMN dismissed TO reason")
      ).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      if (error.reason._tag !== "SchemaDrift") {
        return assert.fail("Expected schema drift")
      }
      assert.strictEqual(error.reason.plan._tag, "Underivable")
      assert.include(
        Option.getOrThrow(Array.findFirst(error.reason.actual, String.startsWith("CREATE TABLE `segments`"))),
        "reason"
      )
      assert.include(error.message, "renamed")
    })
  )

  it.effect("refuses an existing store whose index is gone", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Database.Database.use((db) => db.$client.unsafe("DROP INDEX segments_by_location")).pipe(
        Effect.provide(TestDatabase.layerFromDirectory(directory))
      )
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      if (error.reason._tag !== "SchemaDrift") {
        return assert.fail("Expected schema drift")
      }
      if (error.reason.plan._tag !== "Statements") {
        return assert.fail("Expected statements")
      }
      assert.lengthOf(error.reason.plan.statements, 1)
      assert.include(error.reason.plan.statements[0], "CREATE INDEX `segments_by_location`")
    })
  )

  it.effect("keeps segments only while their assessment and its model exist", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const segment = (assessment: number) => ({
          assessment,
          conformingProbability: 1,
          violatingProbability: 0,
          notApplicableProbability: 0
        })
        const orphan = yield* db
          .insert(T.segments)
          .values(segment(1))
          .pipe(Effect.asVoid, Database.transaction, Effect.flip)
        assert.strictEqual(orphan.reason._tag, "Query")
        assert.include(orphan.message, "FOREIGN KEY constraint failed")
        const [model] = yield* db.insert(T.models).values({ provider: "openai", model: "m" }).returning()
        assert.isDefined(model)
        const [saved] = yield* db
          .insert(T.assessments)
          .values({
            path: "a.ts",
            model: model.id,
            fileDigest: "f",
            criteriaDigest: "t",
            complete: true
          })
          .returning()
        assert.isDefined(saved)
        yield* db.insert(T.segments).values(segment(saved.id))
        yield* db.delete(T.models)
        const left = yield* db.select().from(T.segments)
        assert.isEmpty(left)
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
    })
  )

  it.effect("uses the main working tree's database from a linked worktree", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const main = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
      const worktree = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
      const row = {
        path: "a.ts",
        model: "openai/m",
        fileDigest: "f",
        criteriaDigest: "t",
        assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
      }
      const linked = <A, E>(rows: Effect.Effect<A, E, Database.Database>) =>
        rows.pipe(
          Effect.provide(LocalDatabase.layerFromGitRoot),
          Effect.provideService(GitRoot, { root: worktree, main })
        )
      yield* TestDatabase.seed([row]).pipe(Effect.provide(TestDatabase.layerFromDirectory(main)))
      const shared = yield* linked(TestDatabase.assessments)
      assert.deepEqual(shared, [row])
      yield* linked(TestDatabase.seed([]))
      const cleared = yield* TestDatabase.assessments.pipe(Effect.provide(TestDatabase.layerFromDirectory(main)))
      assert.deepEqual(cleared, [])
      const separate = yield* fs.exists(path.join(worktree, Database.filename))
      assert.isFalse(separate)
    })
  )
})
