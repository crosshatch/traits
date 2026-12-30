import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as DatabaseError from "./DatabaseError.ts"
import * as Migration from "./Migration.ts"
import migrations from "./migrations.json" with { type: "json" }

/** SQLite user_version counts applied migrations. Append only, including for data-only changes.
 * Run `pnpm exec drizzle-kit generate --name <name>` in packages/traits and then `pnpm tasks codegen`. */
export class Migrations extends Context.Reference<ReadonlyArray<Migration.Migration>>("traits/Database/Migrations", {
  defaultValue: () => migrations
}) {}

/** Only version zero may be empty. An unversioned preview database has no trustworthy migration history. */
const verify = Effect.fn("Database.verify")(function* (
  version: number,
  migrations: ReadonlyArray<Migration.Migration>
) {
  const actual = yield* Migration.definitions
  const expected = version === 0 ? [] : migrations[version - 1]?.definitions
  if (expected === undefined || !Array.makeEquivalence(String.Equivalence)(actual, expected)) {
    const { config } = yield* SqliteClient.SqliteClient
    return yield* DatabaseError.DatabaseError.make({
      reason: DatabaseError.DatabaseErrorReason.cases.SchemaDrift.make({
        path: config.filename,
        version,
        latest: migrations.length,
        actual,
        expected: expected ?? []
      })
    })
  }
})

/** Commit the version with the changes, including migrations that only change data.
 * No copy is saved first: a failure rolls back, and a copy beside the store would be left in the user's repository. */
const upgrade = Effect.gen(function* () {
  const client = yield* SqliteClient.SqliteClient
  const migrations = yield* Migrations
  const [{ user_version: version }] = yield* client`PRAGMA user_version`.pipe(
    Effect.flatMap(S.decodeUnknownEffect(S.Tuple([S.Struct({ user_version: S.Int })]))),
    Effect.catchTags({ SchemaError: DatabaseError.invalidData })
  )
  yield* verify(version, migrations)
  const pending = Array.drop(migrations, version)
  if (Array.isReadonlyArrayEmpty(pending)) {
    return
  }
  yield* Effect.forEach(pending, Migration.applyMigration, { concurrency: 1, discard: true })
  yield* verify(migrations.length, migrations)
  // Re-enabling enforcement after commit would not detect rows orphaned by a table rebuild.
  const violations = yield* client`SELECT 1 FROM pragma_foreign_key_check LIMIT 1`
  if (Array.isReadonlyArrayNonEmpty(violations)) {
    return yield* DatabaseError.DatabaseError.make({
      reason: DatabaseError.DatabaseErrorReason.cases.Migration.make({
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

/** Bring the store to the latest version in one transaction, which holds the write lock so that processes opening it together migrate it once.
 * Foreign keys are off around the transaction, which cannot turn them off itself: with them on, a migration that rebuilds a table deletes the rows that refer to it. */
export const migrate = SqliteClient.SqliteClient.use((client) =>
  Effect.acquireUseRelease(
    client.unsafe("PRAGMA foreign_keys = OFF"),
    () => client.withTransaction(upgrade),
    () => client.unsafe("PRAGMA foreign_keys = ON")
  )
)
