import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Option, Path, String } from "effect"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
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
      const error = yield* Layer.build(TestDatabase.layerAt(directory)).pipe(Effect.flip)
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
      const file = yield* fs.makeTempFileScoped()
      const error = yield* Layer.build(TestDatabase.layerAt(file)).pipe(Effect.flip)
      if (error.reason._tag !== "FileSystem") return assert.fail("Expected a filesystem failure")
      assert.strictEqual(error.reason.cause._tag, "PlatformError")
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
        if (error.reason._tag !== "Query") return assert.fail("Expected a query failure")
        assert.strictEqual(error.reason.cause._tag, "EffectDrizzleQueryError")
        const raw = yield* db.$client.unsafe("SELECT * FROM assessments").pipe(Database.attempt, Effect.flip)
        if (raw.reason._tag !== "Query") return assert.fail("Expected a query failure")
        assert.strictEqual(raw.reason.cause._tag, "SqlError")
        const other = yield* Effect.fail("unrelated" as const).pipe(Database.transaction, Effect.flip)
        assert.strictEqual(other, "unrelated")
      }).pipe(Effect.provide(TestDatabase.layerAt(directory)))
    })
  )

  it.effect("refuses an existing store that lacks current columns, without rewriting it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.scoped(
        Effect.gen(function* () {
          const db = yield* Database.openAt(directory)
          yield* db.$client.unsafe("ALTER TABLE segments DROP COLUMN dismissed")
        })
      )
      const file = path.join(directory, Database.filename)
      const before = yield* fs.readFile(file)
      const error = yield* Database.openAt(directory).pipe(Effect.scoped, Effect.flip)
      if (error.reason._tag !== "SchemaDrift") return assert.fail("Expected schema drift")
      assert.strictEqual(error.reason.path, file)
      assert.deepEqual(error.reason.plan, {
        _tag: "Statements",
        statements: ["ALTER TABLE `segments` ADD `dismissed` text;"]
      })
      const expected = Array.findFirst(error.reason.expected, String.startsWith("CREATE TABLE `segments`"))
      assert.include(Option.getOrThrow(expected), "`dismissed` text")
      const actual = Array.findFirst(error.reason.actual, String.startsWith("CREATE TABLE `segments`"))
      assert.notInclude(Option.getOrThrow(actual), "dismissed")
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
      yield* Effect.scoped(
        Effect.gen(function* () {
          const db = yield* Database.openAt(directory)
          yield* db.$client.unsafe("ALTER TABLE segments RENAME COLUMN dismissed TO reason")
        })
      )
      const error = yield* Database.openAt(directory).pipe(Effect.scoped, Effect.flip)
      if (error.reason._tag !== "SchemaDrift") return assert.fail("Expected schema drift")
      assert.strictEqual(error.reason.plan._tag, "Underivable")
      const actual = Array.findFirst(error.reason.actual, String.startsWith("CREATE TABLE `segments`"))
      assert.include(Option.getOrThrow(actual), "reason")
      assert.include(error.message, "renamed")
    })
  )

  it.effect("refuses an existing store whose index is gone", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.scoped(
        Effect.gen(function* () {
          const db = yield* Database.openAt(directory)
          yield* db.$client.unsafe("DROP INDEX segments_by_location")
        })
      )
      const error = yield* Database.openAt(directory).pipe(Effect.scoped, Effect.flip)
      if (error.reason._tag !== "SchemaDrift") return assert.fail("Expected schema drift")
      if (error.reason.plan._tag !== "Statements") return assert.fail("Expected statements")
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
          compliantProbability: 1,
          violationProbability: 0,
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
            traitPath: "traits/example.md",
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
      }).pipe(Effect.provide(TestDatabase.layerAt(directory)))
    })
  )

  it.effect("does not create a missing main database or follow a symlink to one", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const main = yield* fs.makeTempDirectoryScoped()
      const source = path.join(main, Database.filename)
      const linked = Effect.gen(function* () {
        const root = yield* fs.makeTempDirectoryScoped()
        return yield* TestDatabase.assessments.pipe(
          Effect.provide(Database.layer),
          Effect.provideService(GitRoot, { root, main })
        )
      })
      const missing = yield* linked
      assert.isEmpty(missing)
      const created = yield* fs.exists(source)
      assert.isFalse(created)
      const target = path.join(main, "other.sqlite")
      yield* fs.writeFileString(target, "unrelated")
      yield* fs.symlink(target, source)
      const symlink = yield* linked
      assert.isEmpty(symlink)
      const contents = yield* fs.readFileString(target)
      assert.strictEqual(contents, "unrelated")
    })
  )

  it.effect("starts a new linked worktree with the main working tree's assessments, once", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const main = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
      const worktree = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
      const row = {
        path: "a.ts",
        traitPath: "traits/example.md",
        model: "openai/m",
        fileDigest: "f",
        criteriaDigest: "t",
        assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
      }
      const linked = <A, E>(rows: Effect.Effect<A, E, Database.Database>) =>
        rows.pipe(Effect.provide(Database.layer), Effect.provideService(GitRoot, { root: worktree, main }))
      yield* TestDatabase.seed([row]).pipe(Effect.provide(TestDatabase.layerAt(main)))
      const seeded = yield* linked(TestDatabase.assessments)
      assert.deepEqual(seeded, [row])
      yield* linked(TestDatabase.seed([]))
      const kept = yield* linked(TestDatabase.assessments)
      assert.deepEqual(kept, [])
      const untouched = yield* TestDatabase.assessments.pipe(Effect.provide(TestDatabase.layerAt(main)))
      assert.deepEqual(untouched, [row])
    })
  )
})
