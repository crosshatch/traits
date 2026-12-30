import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Database from "../Database/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"

/** The transaction holds the writer. Copy through a reader and publish the complete copy without replacing a prior one. */
const backup = Effect.fn("migrate.backup")(
  function* (filename: string, name: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const directory = yield* AtomicFile.staging(filename)
    const staged = path.join(directory, Database.filename)
    const client = yield* SqliteClient.make({ filename, readonly: true, disableWAL: true })
    yield* client.backup(staged)
    const destination = `${filename}-before-${name}`
    for (let index = 0; ; index++) {
      const target = index === 0 ? destination : `${destination}-${index}`
      const saved = yield* fs.link(staged, target).pipe(
        Effect.as(true),
        Effect.catchReason("PlatformError", "AlreadyExists", () => Effect.succeed(false))
      )
      if (saved) {
        return
      }
    }
  },
  Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make),
  Effect.scoped,
  Effect.catchIf(S.is(Database.DatabaseErrorReason.cases.FileSystem.fields.cause), (cause) =>
    Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.FileSystem.make({ cause }) })
  )
)

/** Only version zero may be empty. An unversioned preview database has no trustworthy migration history. */
const verify = Effect.fn("migrate.verify")(function* (version: number, migrations: ReadonlyArray<Database.Migration>) {
  const actual = yield* Database.definitions
  const expected = version === 0 ? [] : migrations[version - 1]?.definitions
  if (expected === undefined || !Array.makeEquivalence(String.Equivalence)(actual, expected)) {
    const { config } = yield* SqliteClient.SqliteClient
    return yield* Database.DatabaseError.make({
      reason: Database.DatabaseErrorReason.cases.SchemaDrift.make({
        path: config.filename,
        version,
        latest: migrations.length,
        actual,
        expected: expected ?? []
      })
    })
  }
})

/** The caller holds the write lock. Commit the version with the changes, including migrations that only change data. */
export const migrate = Effect.gen(function* () {
  const client = yield* SqliteClient.SqliteClient
  const migrations = yield* Database.Migrations
  const [{ user_version: version }] = yield* client`PRAGMA user_version`.pipe(
    Effect.flatMap(S.decodeUnknownEffect(S.Tuple([S.Struct({ user_version: S.Int })]))),
    Effect.catchTags({ SchemaError: Database.invalidData })
  )
  yield* verify(version, migrations)
  const pending = Array.drop(migrations, version)
  const first = pending[0]
  if (first === undefined) {
    return
  }
  if (version > 0) {
    yield* backup(client.config.filename, first.name)
  }
  yield* Effect.forEach(pending, Database.applyMigration, { concurrency: 1, discard: true })
  yield* verify(migrations.length, migrations)
  // Re-enabling enforcement after commit would not detect rows orphaned by a table rebuild.
  const violations = yield* client`SELECT 1 FROM pragma_foreign_key_check LIMIT 1`
  if (Array.isReadonlyArrayNonEmpty(violations)) {
    return yield* Database.DatabaseError.make({
      reason: Database.DatabaseErrorReason.cases.Migration.make({
        name: Array.join(
          Array.map(pending, (migration) => migration.name),
          ", "
        ),
        cause: "Foreign key check failed after migration"
      })
    })
  }
  yield* client.unsafe(`PRAGMA user_version = ${migrations.length}`)
})
