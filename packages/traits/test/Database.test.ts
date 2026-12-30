import * as NodeServices from "@effect/platform-node/NodeServices"
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"
import * as Predicate from "effect/Predicate"
import * as S from "effect/Schema"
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
      assert.include(
        Option.getOrThrow(Array.findFirst(error.reason.expected, String.startsWith("CREATE TABLE `segments`"))),
        "`dismissed` text"
      )
      assert.notInclude(
        Option.getOrThrow(Array.findFirst(error.reason.actual, String.startsWith("CREATE TABLE `segments`"))),
        "dismissed"
      )
      assert.include(error.message, file)
      const after = yield* fs.readFile(file)
      assert.deepEqual(after, before)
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
      assert.strictEqual(error.reason._tag, "SchemaDrift")
    })
  )

  it.effect("rejects drift even when ordinary columns, foreign keys and indexes still match", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      for (const statements of [
        [
          "DROP TABLE settings",
          "CREATE TABLE settings (id integer PRIMARY KEY, journal integer DEFAULT false NOT NULL, disabled integer DEFAULT false NOT NULL CHECK(disabled = 0))"
        ],
        ["ALTER TABLE settings ADD COLUMN extra INTEGER AS (disabled + 1)"],
        ["CREATE TRIGGER custom AFTER INSERT ON settings BEGIN DELETE FROM settings; END"],
        [
          "DROP TABLE models",
          "CREATE TABLE models (id integer PRIMARY KEY, provider text NOT NULL, model text NOT NULL, UNIQUE(provider, model))"
        ]
      ]) {
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* Database.Database.use((db) =>
          Effect.forEach(statements, (sql) => db.$client.unsafe(sql), { concurrency: 1, discard: true })
        ).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
        const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
        assert.strictEqual(error.reason._tag, "SchemaDrift")
      }
    })
  )

  it.effect("leaves unversioned stores alone, even a matching preview or a single view", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      for (const preview of [true, false]) {
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* preview
          ? Database.Database.use((db) => db.$client.unsafe("PRAGMA user_version = 0")).pipe(
              Effect.provide(TestDatabase.layerFromDirectory(directory))
            )
          : SqliteClient.SqliteClient.use((client) => client.unsafe("CREATE VIEW custom AS SELECT 1")).pipe(
              Effect.provide(LocalDatabase.layerClientFromDirectory(directory))
            )
        const file = path.join(directory, Database.filename)
        const before = yield* fs.readFile(file)
        const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
        assert.strictEqual(error.reason._tag, "SchemaDrift")
        assert.include(error.message, "no Traits database version")
        const after = yield* fs.readFile(file)
        assert.deepEqual(after, before)
      }
    })
  )

  it.effect("applies later migrations to a store with data, keeping its rows and a copy from before", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const row = {
        path: "a.ts",
        model: "openai/m",
        fileDigest: "f",
        criteriaDigest: "t",
        assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
      }
      yield* TestDatabase.seed([row]).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const migrations = yield* Database.Migrations
      const later = yield* Database.compileMigrations([
        ...migrations,
        // Rebuilds a table that others refer to, as SQLite needs for most changes to a column.
        {
          name: "2_rebuild",
          statements: [
            "CREATE TABLE new_models (id integer PRIMARY KEY AUTOINCREMENT, provider text NOT NULL, model text NOT NULL, note text, UNIQUE(provider, model))",
            "INSERT INTO new_models (id, provider, model) SELECT id, provider, model FROM models",
            "DROP TABLE models",
            "ALTER TABLE new_models RENAME TO models"
          ]
        },
        { name: "3_index", statements: ["CREATE INDEX models_by_note ON models (note)"] }
      ])
      const opened = TestDatabase.assessments.pipe(
        Effect.provide(TestDatabase.layerFromDirectory(directory)),
        Effect.provideService(Database.Migrations, later)
      )
      const migrated = yield* opened
      assert.deepEqual(migrated, [row])
      const reopened = yield* opened
      assert.deepEqual(reopened, [row])
      const files = yield* fs.readDirectory(directory)
      assert.sameMembers(files, [Database.filename, `${Database.filename}-before-2_rebuild`])
      const kept = yield* fs.makeTempDirectoryScoped()
      yield* fs.copyFile(
        path.join(directory, `${Database.filename}-before-2_rebuild`),
        path.join(kept, Database.filename)
      )
      const before = yield* TestDatabase.assessments.pipe(Effect.provide(TestDatabase.layerFromDirectory(kept)))
      assert.deepEqual(before, [row])
      const older = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      assert.strictEqual(older.reason._tag, "SchemaDrift")
      assert.include(older.message, "update Traits")
    })
  )

  it.effect("updates foreign keys and views on rename even when the connection starts in legacy mode", () =>
    Effect.gen(function* () {
      const migrations = yield* Database.compileMigrations([
        {
          name: "1_create",
          statements: [
            "CREATE TABLE parent (id INTEGER PRIMARY KEY)",
            "CREATE TABLE child (parent_id INTEGER REFERENCES parent(id))",
            "CREATE VIEW parent_ids AS SELECT id FROM parent",
            // Simulate a connection with legacy renames enabled before the next migration.
            "PRAGMA legacy_alter_table = ON"
          ]
        },
        { name: "2_rename", statements: ["ALTER TABLE parent RENAME TO renamed"] }
      ])
      yield* Database.Database.use((db) =>
        Effect.gen(function* () {
          // foreign_key_check alone misses stale references when the child table is empty.
          const parents = yield* db.$client`SELECT "table" AS target FROM pragma_foreign_key_list('child')`
          assert.deepEqual(parents, [{ target: "renamed" }])
          const ids = yield* db.$client`SELECT id FROM parent_ids`
          assert.isEmpty(ids)
        })
      ).pipe(
        Effect.provide(TestDatabase.layerFromTemporaryDirectory),
        Effect.provideService(Database.Migrations, migrations)
      )
    })
  )

  it.effect("leaves a store as it was when a migration fails", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped)
      const file = path.join(directory, Database.filename)
      yield* Database.Database.use((db) =>
        db.insert(T.models).values([
          { provider: "openai", model: "a" },
          { provider: "openai", model: "b" }
        ])
      ).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const before = yield* fs.readFile(file)
      const migrations = yield* Database.Migrations
      const later = yield* Database.compileMigrations([
        ...migrations,
        {
          name: "2_unique",
          statements: ["ALTER TABLE models ADD COLUMN note text", "CREATE UNIQUE INDEX one ON models (provider)"]
        }
      ])
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(
        Effect.scoped,
        Effect.provideService(Database.Migrations, later),
        Effect.flip
      )
      assert.strictEqual(error.reason._tag, "Migration")
      const after = yield* fs.readFile(file)
      assert.deepEqual(after, before)
    })
  )

  it.effect("runs a data-only migration once, preserves an earlier backup and refuses a downgrade", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped)
      const old = path.join(directory, `${Database.filename}-before-2_seed`)
      yield* fs.writeFileString(old, "earlier backup")
      const migrations = yield* Database.Migrations
      const later = yield* Database.compileMigrations([
        ...migrations,
        { name: "2_seed", statements: ["INSERT INTO settings (id, disabled) VALUES (1, 1)"] }
      ])
      const open = Database.Database.use((db) => db.select().from(T.settings)).pipe(
        Effect.provide(TestDatabase.layerFromDirectory(directory)),
        Effect.provideService(Database.Migrations, later)
      )
      const migrated = yield* open
      const reopened = yield* open
      assert.deepEqual(migrated, [{ id: 1, journal: false, disabled: true }])
      assert.deepEqual(reopened, migrated)
      const original = yield* fs.readFileString(old)
      assert.strictEqual(original, "earlier backup")
      const files = yield* fs.readDirectory(directory)
      assert.sameMembers(files, [Database.filename, path.basename(old), `${path.basename(old)}-1`])
      const older = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      assert.include(older.message, "update Traits")
    })
  )

  it.effect("rolls back the whole upgrade and its version when a migration orphans an assessment", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* TestDatabase.seed([
        {
          path: "a.ts",
          model: "openai/m",
          fileDigest: "f",
          criteriaDigest: "t",
          assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
        }
      ]).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const file = path.join(directory, Database.filename)
      const before = yield* fs.readFile(file)
      const migrations = yield* Database.Migrations
      const later = yield* Database.compileMigrations([
        ...migrations,
        { name: "2_alter", statements: ["ALTER TABLE models ADD COLUMN note text"] },
        { name: "3_orphan", statements: ["DELETE FROM models"] }
      ])
      const error = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(
        Effect.scoped,
        Effect.provideService(Database.Migrations, later),
        Effect.flip
      )
      assert.strictEqual(error.reason._tag, "Migration")
      assert.include(error.message, "Foreign key check failed")
      const after = yield* fs.readFile(file)
      assert.deepEqual(after, before)
      yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped)
    })
  )

  it.effect("has a migration for every change to the tables", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* path.fromFileUrl(new URL("../Database/migrations", import.meta.url))
      const names = yield* fs.readDirectory(directory).pipe(Effect.map(Array.sort(Order.String)))
      const migrations = yield* Database.Migrations
      assert.deepEqual(
        Array.map(migrations, (migration) => migration.name),
        names,
        "Run `pnpm tasks codegen`"
      )
      const { generateDrizzleJson, generateMigration } = yield* Effect.promise(
        () => import("drizzle-kit/payload/sqlite")
      )
      const current = yield* Effect.promise(() => generateDrizzleJson(T))
      const latest = yield* fs
        .readFileString(path.join(directory, Option.getOrThrow(Array.last(names)), "snapshot.json"))
        .pipe(
          Effect.flatMap(
            S.decodeEffect(S.fromJsonString(S.declare((input): input is typeof current => Predicate.isObject(input))))
          )
        )
      const statements = yield* Effect.promise(() => generateMigration(latest, current))
      assert.deepEqual(statements, [], "Run `pnpm exec drizzle-kit generate` in packages/traits")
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
