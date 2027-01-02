import * as NodeServices from "@effect/platform-node/NodeServices"
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as PlatformError from "effect/PlatformError"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as SqlClient from "effect/sql/SqlClient"
import type * as SqlError from "effect/sql/SqlError"
import * as String from "effect/String"
import * as TestClock from "effect/testing/TestClock"

import insertBaselines from "../Assessment/sql/insertBaselines.sql"
import lookupDecisions from "../Assessment/sql/lookupDecisions.sql"
import pageDecisionsForPruning from "../Assessment/sql/pageDecisionsForPruning.sql"
import upsertDecisions from "../Assessment/sql/upsertDecisions.sql"
import dismissComparisons from "../Comparison/sql/dismissComparisons.sql"
import lookupComparisons from "../Comparison/sql/lookupComparisons.sql"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import countRows from "./countRows.sql"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

const row = {
  of: { path: "a.ts", segment: String.repeat("0", 64), criteria: String.repeat("1", 64) },
  model: "openai/m",
  scores: TestScores.make(1, 0.1)
} satisfies TestDatabase.SavedDecision

layer(Layer.mergeAll(NodeServices.layer, TestUserDirectories.layer))("Database", (it) => {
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

  it.effect("rolls back the transaction when a model upsert returns no row", () =>
    Effect.gen(function* () {
      const db = yield* SqlClient.SqlClient
      yield* db.unsafe(
        "CREATE TEMP TRIGGER skip_model BEFORE INSERT ON models WHEN NEW.model = 'skip' BEGIN SELECT RAISE(IGNORE); END"
      )
      const exit = yield* Effect.gen(function* () {
        yield* Database.run(Database.ensureModel, { provider: "openai", model: "first" })
        yield* Database.run(Database.ensureModel, { provider: "openai", model: "skip" })
      }).pipe(Database.transaction, Effect.exit)
      assert.isTrue(Exit.hasDies(exit))
      const count = yield* TestDatabase.count("models")
      assert.strictEqual(count, 0)
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )

  it.effect("says why SQLite refused a query, and keeps the failure it wraps", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db.unsafe("DROP TABLE decisions")
        const error = yield* Database.run(pageDecisionsForPruning, { after: 0 }).pipe(Database.transaction, Effect.flip)
        assert.strictEqual(error._tag, "DatabaseError")
        assert.strictEqual(error.message, "Cannot access the Traits database: no such table: decisions")
        if (error.reason._tag !== "Query") {
          return assert.fail("Expected a query failure")
        }
        assert.strictEqual(error.reason.cause._tag, "SqlError")
        const raw = yield* db.unsafe("SELECT * FROM decisions").pipe(Database.attempt, Effect.flip)
        assert.strictEqual(raw.reason._tag, "Query")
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
      yield* SqlClient.SqlClient.use((db) => db.unsafe("ALTER TABLE overrides DROP COLUMN reason")).pipe(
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
        Option.getOrThrow(Array.findFirst(error.reason.expected, String.startsWith("CREATE TABLE `overrides`"))),
        "`reason` text"
      )
      assert.notInclude(
        Option.getOrThrow(Array.findFirst(error.reason.actual, String.startsWith("CREATE TABLE `overrides`"))),
        "reason"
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
      yield* SqlClient.SqlClient.use((db) => db.unsafe("DROP INDEX decisions_by_model")).pipe(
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
          "CREATE TABLE settings (id integer PRIMARY KEY, disabled integer DEFAULT false NOT NULL CHECK(disabled = 0))"
        ],
        ["ALTER TABLE settings ADD COLUMN extra INTEGER AS (disabled + 1)"],
        ["CREATE TRIGGER custom AFTER INSERT ON settings BEGIN DELETE FROM settings; END"],
        [
          "DROP TABLE models",
          "CREATE TABLE models (id integer PRIMARY KEY, provider text NOT NULL, model text NOT NULL, UNIQUE(provider, model))"
        ]
      ]) {
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* SqlClient.SqlClient.use((db) =>
          Effect.forEach(statements, (sql) => db.unsafe(sql), { concurrency: 1, discard: true })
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
          ? SqlClient.SqlClient.use((db) => db.unsafe("PRAGMA user_version = 0")).pipe(
              Effect.provide(TestDatabase.layerFromDirectory(directory))
            )
          : SqliteClient.make({ filename: path.join(directory, Database.filename), disableWAL: true }).pipe(
              Effect.flatMap((client) => client.unsafe("CREATE VIEW custom AS SELECT 1")),
              Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make),
              Effect.scoped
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

  it.effect("applies later migrations to a store with data, keeping its rows and adding no file beside it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* TestDatabase.seed({ decisions: [row] }).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const later = yield* Database.compileMigrations([
        ...Array.map(Database.releasedMigrations, (migration) => migration.step),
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
      const opened = TestDatabase.decisions.pipe(Effect.provide(TestDatabase.layerWithMigrations(directory, later)))
      const migrated = yield* opened
      assert.deepEqual(migrated, [row])
      const reopened = yield* opened
      assert.deepEqual(reopened, [row])
      const files = yield* fs.readDirectory(directory)
      assert.deepEqual(files, [Database.filename])
      const older = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      assert.strictEqual(older.reason._tag, "SchemaDrift")
      assert.include(older.message, "update Traits")
    })
  )

  it.effect("uses the unique indexes of decisions, overrides and comparisons for batch queries", () =>
    Effect.gen(function* () {
      const db = yield* SqlClient.SqlClient
      const plan = (sql: string) =>
        db.unsafe<{ readonly detail: string }>(`EXPLAIN QUERY PLAN ${sql}`).pipe(
          Effect.map((rows) =>
            Array.join(
              Array.map(rows, (row) => row.detail),
              "\n"
            )
          )
        )
      const comparisons = yield* plan(lookupComparisons.sql)
      const dismissals = yield* plan(dismissComparisons.sql)
      const lookups = yield* plan(lookupDecisions.sql)
      const upserts = yield* plan(upsertDecisions.sql)
      const baselines = yield* plan(insertBaselines.sql)
      assert.include(comparisons, "model=? AND first=? AND second=?")
      assert.include(dismissals, "model=? AND first=? AND second=?")
      assert.include(lookups, "segment=? AND criteria=? AND model=?")
      assert.include(lookups, "sqlite_autoindex_overrides_1 (segment=? AND criteria=?)")
      for (const planned of [lookups, upserts, baselines]) {
        assert.include(planned, "sqlite_autoindex_segments_1 (path=? AND digest=?)")
        assert.include(planned, "sqlite_autoindex_criteria_1 (digest=?)")
      }
    }).pipe(Effect.provide(TestDatabase.layerFromTemporaryDirectory))
  )

  it.effect("drops rows no reader accepts when it adds constraints, and refuses them afterwards", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const db = yield* SqliteClient.make({ filename: path.join(directory, Database.filename), disableWAL: true })
      const migrate = Database.migrate({ backup: false }).pipe(Effect.provideService(SqliteClient.SqliteClient, db))
      yield* migrate.pipe(Effect.provideService(Database.Migrations, Array.take(Database.releasedMigrations, 1)))
      yield* Effect.forEach(
        [
          "INSERT INTO models (id, provider, model) VALUES (1, 'openai', 'm')",
          "INSERT INTO assessments (id, path, model, fileDigest, criteriaDigest, complete, baselined) VALUES (1, 'kept.ts', 1, 'f', 't', 5, 0), (2, 'range.ts', 1, 'f', 't', 1, 0), (3, 'partial.ts', 1, 'f', 't', 1, 0)",
          "INSERT INTO segments (id, assessment, startLine, startColumn, endLine, endColumn, conformingProbability, violatingProbability, notApplicableProbability, dismissed) VALUES (1, 1, NULL, NULL, NULL, NULL, 1, 0, 0, NULL), (2, 1, NULL, NULL, NULL, NULL, 0, 1, 0, 'later'), (3, 1, 1, 1, 2, 1, 1, 0, 0, NULL), (4, 1, 1, 1, 2, 1, 0.5, 0.5, 0, NULL), (5, 2, 1, 1, 2, 1, 2, 0, 0, NULL), (6, 2, 3, 1, 4, 1, 1, 0, 0, NULL), (7, 3, 1, NULL, 2, 1, 1, 0, 0, NULL)",
          "INSERT INTO comparisons (id, model, first, second, relation, probability) VALUES (1, 1, 'a', 'b', 'distinct', 0.5), (2, 1, 'a', 'c', 'unrelated', 0.5), (3, 1, 'a', 'd', 'overlap', 1.5)",
          "INSERT INTO settings (id, disabled) VALUES (1, 7), (2, 1)"
        ],
        (statement) => db.unsafe(statement),
        { concurrency: 1, discard: true }
      )
      yield* migrate.pipe(Effect.provideService(Database.Migrations, Array.take(Database.releasedMigrations, 3)))
      const assessments = yield* db.unsafe("SELECT id, complete FROM assessments ORDER BY id")
      const segments = yield* db.unsafe("SELECT id, dismissed FROM segments ORDER BY id")
      const comparisons = yield* db.unsafe("SELECT id FROM comparisons ORDER BY id")
      const settings = yield* db.unsafe("SELECT id, disabled FROM settings ORDER BY id")
      assert.deepEqual(assessments, [{ id: 1, complete: 1 }])
      assert.deepEqual(segments, [
        { id: 2, dismissed: "later" },
        { id: 4, dismissed: null }
      ])
      assert.deepEqual(comparisons, [{ id: 1 }])
      assert.deepEqual(settings, [{ id: 1, disabled: 1 }])
      const refused = yield* Effect.forEach(
        [
          "INSERT INTO assessments (path, model, fileDigest, criteriaDigest, complete) VALUES ('b.ts', 1, 'f', 't', 2)",
          "INSERT INTO segments (assessment, conformingProbability, violatingProbability, notApplicableProbability) VALUES (1, 1, 0, 0)",
          "INSERT INTO segments (assessment, startLine, startColumn, endLine, endColumn, conformingProbability, violatingProbability, notApplicableProbability) VALUES (1, 1, 1, 2, 1, 1, 0, 0)",
          "INSERT INTO segments (assessment, startLine, conformingProbability, violatingProbability, notApplicableProbability) VALUES (1, 9, 1, 0, 0)",
          "INSERT INTO segments (assessment, startLine, startColumn, endLine, endColumn, conformingProbability, violatingProbability, notApplicableProbability) VALUES (1, 5, 1, 6, 1, 1.5, 0, 0)",
          "INSERT INTO comparisons (model, first, second, relation, probability) VALUES (1, 'x', 'y', 'unrelated', 0.5)",
          "INSERT INTO settings (id, disabled) VALUES (2, 0)"
        ],
        (statement) => db.unsafe(statement).pipe(Effect.flip),
        { concurrency: 1 }
      )
      assert.lengthOf(refused, 7)
      const accepted = yield* db.unsafe(
        "INSERT INTO segments (assessment, startLine, startColumn, endLine, endColumn, conformingProbability, violatingProbability, notApplicableProbability) VALUES (1, 5, 1, 6, 1, 1, 0, 0) RETURNING id"
      )
      assert.lengthOf(accepted, 1)
    }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make))
  )

  it.effect(
    "waits out a write lock held for longer than one busy wait when it opens a store",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const directory = yield* fs.makeTempDirectoryScoped()
        const writer = yield* SqliteClient.make({ filename: path.join(directory, Database.filename), disableWAL: true })
        yield* writer.unsafe("BEGIN IMMEDIATE")
        yield* writer.unsafe("COMMIT").pipe(Effect.delay("1 second"), Effect.forkScoped)
        yield* Layer.build(LocalDatabase.layerFromDirectory(directory, { backup: false }))
        const version = yield* writer.unsafe("PRAGMA user_version")
        assert.deepEqual(version, [{ user_version: Database.releasedMigrations.length }])
      }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make), Effect.scoped, TestClock.withLive),
    30_000
  )

  it.effect("distinguishes stores with the same slug and bounds backup filenames", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const paths = yield* Effect.forEach(
        ["a-b", "a/b", "東京", "大阪", path.join(String.repeat("x", 150), String.repeat("a", 150))],
        Effect.fnUntraced(function* (name) {
          const directory = path.join(root, name)
          yield* fs.makeDirectory(directory, { recursive: true })
          const file = path.join(directory, Database.filename)
          yield* fs.writeFileString(file, "")
          const backup = yield* Database.backupPath(file)
          assert.isBelow(path.basename(backup).length, 256)
          return backup
        }),
        { concurrency: 1 }
      )
      assert.lengthOf(Array.dedupe(paths), paths.length)
    })
  )

  it.effect("retries a backup if another connection writes before the upgrade lock", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const file = path.join(directory, Database.filename)
      const db = yield* SqliteClient.make({ filename: file, disableWAL: true })
      const writer = yield* SqliteClient.make({ filename: file, disableWAL: true })
      yield* Database.migrate({ backup: true }).pipe(
        Effect.provideService(Database.Migrations, Array.take(Database.releasedMigrations, 1)),
        Effect.provideService(SqliteClient.SqliteClient, db)
      )
      let copies = 0
      const original = db.backup
      const backup = (destination: string) =>
        original(destination).pipe(
          Effect.tap(() =>
            ++copies === 1 ? writer.unsafe("INSERT INTO settings (id, disabled) VALUES (1, 1)") : Effect.void
          )
        )
      yield* Database.migrate({ backup: true }).pipe(
        Effect.provideService(SqliteClient.SqliteClient, Object.assign(db, { backup }))
      )
      assert.strictEqual(copies, 2)
      const saved = yield* SqliteClient.make({ filename: yield* Database.backupPath(file), readonly: true })
      const rows = yield* saved.unsafe("SELECT disabled FROM settings")
      assert.deepEqual(rows, [{ disabled: 1 }])
    }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make))
  )

  it.effect("gives up on an upgrade when every backup is outrun by another connection's writes", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const file = path.join(directory, Database.filename)
      const db = yield* SqliteClient.make({ filename: file, disableWAL: true })
      const writer = yield* SqliteClient.make({ filename: file, disableWAL: true })
      yield* Database.migrate({ backup: true }).pipe(
        Effect.provideService(Database.Migrations, Array.take(Database.releasedMigrations, 1)),
        Effect.provideService(SqliteClient.SqliteClient, db)
      )
      let copies = 0
      const original = db.backup
      const backup = (destination: string) =>
        original(destination).pipe(
          Effect.tap(() =>
            writer.unsafe(`INSERT INTO models (provider, model) VALUES ('provider', 'model-${++copies}')`)
          )
        )
      const error = yield* Database.migrate({ backup: true }).pipe(
        Effect.provideService(SqliteClient.SqliteClient, Object.assign(db, { backup })),
        Effect.flip
      )
      assert.strictEqual(error.reason._tag, "Busy")
      assert.include(error.message, "Stop the other Traits commands")
      assert.strictEqual(copies, 5)
      const version = yield* writer.unsafe("PRAGMA user_version")
      assert.deepEqual(version, [{ user_version: 1 }])
      const copy = yield* Database.backupPath(file)
      const kept = yield* fs.exists(copy)
      assert.isFalse(kept)
    }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make))
  )

  it.effect("copies a store with rows out of the repository before each upgrade, keeping only the last copy", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const home = yield* fs.makeTempDirectoryScoped()
      const directories = yield* TestUserDirectories.make(home)
      const backups = path.join(home, "data", "traits", "before-upgrade")
      const open = (migrations: ReadonlyArray<Database.Migration>) =>
        TestDatabase.decisions.pipe(
          Effect.provide(LocalDatabase.layerFromDirectory(directory, { backup: true })),
          Effect.provideService(Database.Migrations, migrations),
          Effect.provideService(UserDirectories.UserDirectories, directories)
        )
      yield* open(Database.releasedMigrations)
      const unused = yield* fs.exists(backups)
      assert.isFalse(unused)
      yield* TestDatabase.seed({ decisions: [row] }).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const steps = Array.map(Database.releasedMigrations, (migration) => migration.step)
      const first = { name: "2_index", statements: ["CREATE INDEX models_by_model ON models (model)"] }
      const copied = Effect.gen(function* () {
        const files = yield* fs.readDirectory(backups)
        const [file] = files
        assert.lengthOf(files, 1)
        assert.isDefined(file)
        const client = yield* SqliteClient.make({ filename: path.join(backups, file), readonly: true })
        const [version] = yield* client.unsafe("PRAGMA user_version")
        const saved = yield* client.unsafe("SELECT path FROM segments")
        return { version, saved }
      }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make), Effect.scoped)

      const second = yield* Database.compileMigrations([...steps, first])
      const migrated = yield* open(second)
      assert.deepEqual(migrated, [row])
      const before = yield* copied
      assert.deepEqual(before, { version: { user_version: steps.length }, saved: [{ path: "a.ts" }] })

      const third = yield* Database.compileMigrations([
        ...steps,
        first,
        { name: "3_index", statements: ["CREATE INDEX models_by_provider ON models (provider)"] }
      ])
      yield* open(third)
      const replaced = yield* copied
      assert.deepEqual(replaced, { version: { user_version: steps.length + 1 }, saved: [{ path: "a.ts" }] })
      const beside = yield* fs.readDirectory(directory)
      assert.deepEqual(beside, [Database.filename])
    })
  )

  it.effect("updates foreign keys and views on rename even when the connection starts in legacy mode", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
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
      yield* SqlClient.SqlClient.use((db) =>
        Effect.gen(function* () {
          // foreign_key_check alone misses stale references when the child table is empty.
          const parents = yield* db`SELECT "table" AS target FROM pragma_foreign_key_list('child')`
          assert.deepEqual(parents, [{ target: "renamed" }])
          const ids = yield* db`SELECT id FROM parent_ids`
          assert.isEmpty(ids)
        })
      ).pipe(Effect.provide(TestDatabase.layerWithMigrations(directory, migrations)))
    })
  )

  it.effect("leaves a store as it was when a migration fails", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped)
      const file = path.join(directory, Database.filename)
      yield* SqlClient.SqlClient.use(
        (db) =>
          db`INSERT INTO models ${db.insert([
            { provider: "openai", model: "a" },
            { provider: "openai", model: "b" }
          ])}`
      ).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const before = yield* fs.readFile(file)
      const later = yield* Database.compileMigrations([
        ...Array.map(Database.releasedMigrations, (migration) => migration.step),
        {
          name: "2_unique",
          statements: ["ALTER TABLE models ADD COLUMN note text", "CREATE UNIQUE INDEX one ON models (provider)"]
        }
      ])
      const error = yield* Layer.build(TestDatabase.layerWithMigrations(directory, later)).pipe(
        Effect.scoped,
        Effect.flip
      )
      if (error.reason._tag !== "Migration") {
        return assert.fail("Expected a failed migration")
      }
      const copy = error.reason.backup
      assert.isDefined(copy)
      assert.include(error.message, `A copy from before the upgrade is at ${copy}.`)
      const after = yield* fs.readFile(file)
      assert.deepEqual(after, before)
    })
  )

  it.effect("runs a data-only migration once and refuses a downgrade", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped)
      const later = yield* Database.compileMigrations([
        ...Array.map(Database.releasedMigrations, (migration) => migration.step),
        { name: "2_seed", statements: ["INSERT INTO settings (id, disabled) VALUES (1, 1)"] }
      ])
      const open = SqlClient.SqlClient.use((db) => db`SELECT * FROM settings`).pipe(
        Effect.provide(TestDatabase.layerWithMigrations(directory, later))
      )
      const migrated = yield* open
      const reopened = yield* open
      assert.deepEqual(migrated, [{ id: 1, disabled: 1 }])
      assert.deepEqual(reopened, migrated)
      const older = yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped, Effect.flip)
      assert.include(older.message, "update Traits")
    })
  )

  it.effect("rolls back the whole upgrade and its version when a migration orphans a decision", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* TestDatabase.seed({ decisions: [row] }).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      const file = path.join(directory, Database.filename)
      const before = yield* fs.readFile(file)
      const later = yield* Database.compileMigrations([
        ...Array.map(Database.releasedMigrations, (migration) => migration.step),
        { name: "2_alter", statements: ["ALTER TABLE models ADD COLUMN note text"] },
        { name: "3_orphan", statements: ["DELETE FROM models"] }
      ])
      const error = yield* Layer.build(TestDatabase.layerWithMigrations(directory, later)).pipe(
        Effect.scoped,
        Effect.flip
      )
      assert.strictEqual(error.reason._tag, "Migration")
      assert.include(error.message, "Foreign key check failed")
      const after = yield* fs.readFile(file)
      assert.deepEqual(after, before)
      yield* Layer.build(TestDatabase.layerFromDirectory(directory)).pipe(Effect.scoped)
    })
  )

  it.effect("has a locked migration for every change to the schema", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const cli = yield* path.fromFileUrl(new URL("cli.js", import.meta.resolve("reylo")))
      const { exit } = yield* ChildProcess.make(
        process.execPath,
        [cli, "migrate", "deploy", "--dry-run", "--url", `sqlite:${path.join(directory, "shadow.sqlite")}`],
        { cwd: yield* path.fromFileUrl(new URL("..", import.meta.url)) }
      ).pipe(ProcessUtil.run)
      assert.strictEqual(
        exit.exitCode,
        0,
        `Run \`pnpm exec reylo migrate new <name>\` and \`pnpm exec reylo migrate dev\` in packages/traits\n${exit.stderr}`
      )
    })
  )

  it.effect("drops decisions keyed by a version of a file, and keeps comparisons and settings", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const db = yield* SqliteClient.make({ filename: path.join(directory, Database.filename), disableWAL: true })
      const migrate = Database.migrate({ backup: false }).pipe(Effect.provideService(SqliteClient.SqliteClient, db))
      yield* migrate.pipe(Effect.provideService(Database.Migrations, Array.take(Database.releasedMigrations, 3)))
      yield* Effect.forEach(
        [
          "INSERT INTO models (id, provider, model) VALUES (1, 'openai', 'm')",
          "INSERT INTO assessments (id, path, model, fileDigest, criteriaDigest, complete, baselined) VALUES (1, 'a.ts', 1, 'f', 't', 1, 0), (2, 'b.ts', 1, 'f', 't', 0, 1)",
          "INSERT INTO segments (id, assessment, conformingProbability, violatingProbability, notApplicableProbability, dismissed) VALUES (7, 1, 0, 1, 0, 'Verified')",
          "INSERT INTO comparisons (model, first, second, relation, probability) VALUES (1, 'a', 'b', 'distinct', 0.5)",
          "INSERT INTO settings (id, disabled) VALUES (1, 1)"
        ],
        (statement) => db.unsafe(statement),
        { concurrency: 1, discard: true }
      )
      yield* migrate
      const counts = yield* Database.run(countRows).pipe(Effect.provideService(SqlClient.SqlClient, db))
      assert.deepEqual(counts, {
        models: 1,
        segments: 0,
        criteria: 0,
        decisions: 0,
        overrides: 0,
        comparisons: 1,
        locks: 0,
        settings: 1
      })
      const first = yield* db.unsafe("INSERT INTO segments (digest, path) VALUES ('s', 'a.ts') RETURNING id")
      assert.deepEqual(first, [{ id: 1 }])
    }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make))
  )

  it.effect("preserves valid decisions when adding the positive total constraint", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* TestDatabase.seed({ decisions: [row] }).pipe(
        Effect.provide(TestDatabase.layerWithMigrations(directory, Array.take(Database.releasedMigrations, 4)))
      )
      const saved = yield* TestDatabase.decisions.pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
      assert.deepEqual(saved, [row])
    })
  )

  it.effect("keeps decisions and passes only while their segment, criteria and model exist, once for each", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        const decision = {
          segment: 1,
          criteria: 1,
          model: 1,
          conformingProbability: 1,
          violatingProbability: 0,
          notApplicableProbability: 0
        }
        const refused = (statement: Effect.Effect<unknown, SqlError.SqlError>) =>
          statement.pipe(
            Effect.asVoid,
            Database.attempt,
            Effect.flip,
            Effect.map((error) => error.message)
          )
        const orphan = yield* refused(db`INSERT INTO decisions ${db.insert(decision)}`.pipe(db.withTransaction))
        assert.include(orphan, "FOREIGN KEY constraint failed")
        const unpinned = yield* refused(
          db`INSERT INTO overrides ${db.insert({ segment: 1, criteria: 1 })}`.pipe(db.withTransaction)
        )
        assert.include(unpinned, "FOREIGN KEY constraint failed")
        yield* Database.run(Database.ensureModel, { provider: "openai", model: "m" })
        yield* db`INSERT INTO segments ${db.insert({ digest: "s", path: "a.ts" })}`
        yield* db`INSERT INTO criteria ${db.insert({ digest: "c" })}`
        yield* db`INSERT INTO decisions ${db.insert(decision)}`
        yield* db`INSERT INTO overrides ${db.insert({ segment: 1, criteria: 1 })}`
        const repeated = yield* Effect.forEach(
          [
            db`INSERT INTO segments ${db.insert({ digest: "s", path: "a.ts" })}`,
            db`INSERT INTO criteria ${db.insert({ digest: "c" })}`,
            db`INSERT INTO decisions ${db.insert(decision)}`,
            db`INSERT INTO overrides ${db.insert({ segment: 1, criteria: 1, reason: "Verified" })}`
          ],
          refused,
          { concurrency: 1 }
        )
        for (const message of repeated) {
          assert.include(message, "UNIQUE constraint failed")
        }
        const unlikely = yield* refused(db`UPDATE decisions SET conformingProbability = 1.5`)
        assert.include(unlikely, "CHECK constraint failed")
        const empty = yield* refused(db`UPDATE decisions SET conformingProbability = 0`)
        assert.include(empty, "decisions_positive_total")
        yield* db`DELETE FROM models`
        const decided = yield* TestDatabase.count("decisions")
        assert.strictEqual(decided, 0)
        const passed = yield* TestDatabase.count("overrides")
        assert.strictEqual(passed, 1)
        yield* db`DELETE FROM criteria`
        const left = yield* TestDatabase.count("overrides")
        assert.strictEqual(left, 0)
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(directory)))
    })
  )

  it.effect("uses the main working tree's database from a linked worktree", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const main = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
      const worktree = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
      const linked = <A, E>(rows: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        rows.pipe(
          Effect.provide(LocalDatabase.layerFromGitRoot),
          Effect.provideService(GitRoot, { root: worktree, main })
        )
      yield* TestDatabase.seed({ decisions: [row] }).pipe(Effect.provide(TestDatabase.layerFromDirectory(main)))
      const shared = yield* linked(TestDatabase.decisions)
      assert.deepEqual(shared, [row])
      yield* linked(TestDatabase.seed({}))
      const cleared = yield* TestDatabase.decisions.pipe(Effect.provide(TestDatabase.layerFromDirectory(main)))
      assert.deepEqual(cleared, [])
      const separate = yield* fs.exists(path.join(worktree, Database.filename))
      assert.isFalse(separate)
    })
  )
})
