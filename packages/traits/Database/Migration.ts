import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as S from "effect/Schema"
import * as SqlSchema from "effect/sql/SqlSchema"
import * as String from "effect/String"

import * as AtomicFile from "../util/AtomicFile.ts"
import { slug } from "../util/slug.ts"
import * as DatabaseError from "./DatabaseError.ts"
import released from "./migrations.json" with { type: "json" }

/** The SQL of one change to the store. */
export type MigrationStep = typeof MigrationStep.Type
export const MigrationStep = S.Struct({ name: S.String, statements: S.Array(S.String) })

/** A step in release order, with the exact definitions SQLite stores after it. */
export type Migration = typeof Migration.Type
export const Migration = S.Struct({ step: MigrationStep, definitions: S.Array(S.String) })

/** The migrations of this release. SQLite user_version counts the ones applied, so append only, including for data-only changes.
 * Edit `reylo/schema.sql`, run `pnpm exec reylo migrate new <name>` and `pnpm exec reylo migrate dev` in packages/traits, and then `pnpm tasks codegen`. */
export const releasedMigrations: ReadonlyArray<Migration> = released

/** Migration history for this store. Tests can provide a different release history. */
export class Migrations extends Context.Reference<ReadonlyArray<Migration>>("traits/Database/Migrations", {
  defaultValue: () => releasedMigrations
}) {}

/** Include views, triggers and the full text of constraints. SQLite reserves names starting with sqlite_. */
export const definitions = SqlSchema.findAll({
  Request: S.Void,
  Result: S.Struct({ sql: S.String }),
  execute: () =>
    SqliteClient.SqliteClient.use(
      (client) =>
        client`SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND lower(name) NOT GLOB 'sqlite_*' ORDER BY tbl_name, type DESC, name`
    )
})().pipe(Effect.map(Array.map((row) => row.sql)), Effect.catchTags({ SchemaError: DatabaseError.invalidData }))

const apply = Effect.fn("Database.applyMigration")(function* (step: MigrationStep) {
  const client = yield* SqliteClient.SqliteClient
  // Renames must rewrite references even while foreign key enforcement is off for table rebuilds.
  yield* client.unsafe("PRAGMA legacy_alter_table = OFF")
  yield* Effect.forEach(step.statements, (statement) => client.unsafe(statement), {
    concurrency: 1,
    discard: true
  }).pipe(
    Effect.mapError((cause) =>
      DatabaseError.DatabaseError.make({
        reason: DatabaseError.DatabaseErrorReason.cases.Migration.make({ name: step.name, cause })
      })
    )
  )
})

/** Replay only during code generation and tests. Opening a store just reads the recorded definitions. */
export const compileMigrations = Effect.fn("Database.compileMigrations")(
  function* (steps: ReadonlyArray<MigrationStep>) {
    const client = yield* SqliteClient.make({ filename: ":memory:", disableWAL: true })
    yield* client.unsafe("PRAGMA foreign_keys = OFF")
    return yield* Effect.forEach(
      steps,
      Effect.fnUntraced(function* (step) {
        yield* apply(step)
        return Migration.make({ step, definitions: yield* definitions })
      }),
      { concurrency: 1 }
    ).pipe(Effect.provideService(SqliteClient.SqliteClient, client), client.withTransaction)
  },
  Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make),
  Effect.scoped
)

/** Only version zero may be empty. An unversioned preview database has no trustworthy migration history. */
const verify = Effect.fn("Database.verify")(function* (version: number, migrations: ReadonlyArray<Migration>) {
  const actual = yield* definitions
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

/** Where the copy of a store from before its last upgrade is kept: in the user's data directory, outside any repository, one for each store. */
export const backupPath = Effect.fnUntraced(function* (file: string) {
  const path = yield* Path.Path
  const directories = yield* UserDirectories.UserDirectories
  const data = yield* directories.data("traits")
  const fs = yield* FileSystem.FileSystem
  const canonical = yield* fs.realPath(file)
  const label = String.slice(slug(path.basename(path.dirname(canonical))), 0, 48)
  const digest = yield* Digest.Digest.use((crypto) =>
    crypto.digestHex(Digest.sha256, new TextEncoder().encode(canonical))
  ).pipe(Effect.provide(Digest.layerWebCrypto))
  return path.join(data, "before-upgrade", `${String.isEmpty(label) ? "store" : label}-${digest}.sqlite`)
})

export interface MigrationOptions {
  /** Save a recovery copy before upgrading. Only disposable stores opt out. */
  readonly backup: boolean
}

/** Bring the store to the last of the migrations in one transaction, which holds the write lock so that processes opening it together migrate it once. The version commits with the changes, including migrations that only change data.
 * Foreign keys are off around the transaction, which cannot turn them off itself: with them on, a migration that rebuilds a table deletes the rows that refer to it.
 * When backup is enabled, a store with rows to lose is copied to `backupPath` first, replacing the copy from its upgrade before. The copy is kept only if no other process wrote to the store before the upgrade took the write lock. After five copies that writes outran, the upgrade fails and the store is left as it was. A failure rolls back, but a migration that runs and is wrong does not, and neither does a repair made by hand. */
export const migrate = Effect.fn("Database.migrate")(function* ({ backup: shouldBackup }: MigrationOptions) {
  const migrations = yield* Migrations
  const client = yield* SqliteClient.SqliteClient
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const version = client`PRAGMA user_version`.pipe(
    Effect.flatMap(S.decodeUnknownEffect(S.Tuple([S.Struct({ user_version: S.Int })]))),
    Effect.map(([{ user_version }]) => user_version),
    Effect.catchTags({ SchemaError: DatabaseError.invalidData })
  )
  const dataVersion = client`PRAGMA data_version`.pipe(
    Effect.flatMap(S.decodeUnknownEffect(S.Tuple([S.Struct({ data_version: S.Int })]))),
    Effect.map(([row]) => row.data_version),
    Effect.catchTags({ SchemaError: DatabaseError.invalidData })
  )
  const stage = Effect.gen(function* () {
    const backup = yield* backupPath(client.config.filename)
    yield* fs.makeDirectory(path.dirname(backup), { recursive: true })
    const directory = yield* AtomicFile.staging(backup)
    const copy = path.join(directory, path.basename(backup))
    const revision = yield* dataVersion
    yield* client.backup(copy)
    return { copy, backup, revision }
  })
  const attempt = Effect.gen(function* () {
    const before = yield* version
    const staged = shouldBackup && before > 0 && before < migrations.length ? yield* stage : undefined
    const upgrade = Effect.gen(function* () {
      const current = yield* version
      if (current !== before || (staged !== undefined && (yield* dataVersion) !== staged.revision)) {
        return false
      }
      yield* verify(current, migrations)
      const pending = Array.drop(migrations, current)
      if (Array.isReadonlyArrayEmpty(pending)) {
        return true
      }
      if (staged !== undefined) {
        yield* fs.rename(staged.copy, staged.backup)
      }
      const failed = (name: string, cause: unknown) =>
        DatabaseError.DatabaseError.make({
          reason: DatabaseError.DatabaseErrorReason.cases.Migration.make({
            name,
            cause,
            ...(staged !== undefined && { backup: staged.backup })
          })
        })
      yield* Effect.forEach(pending, (migration) => apply(migration.step), { concurrency: 1, discard: true }).pipe(
        Effect.mapError((error) =>
          error.reason._tag === "Migration" ? failed(error.reason.name, error.reason.cause) : error
        )
      )
      yield* verify(migrations.length, migrations)
      // Re-enabling enforcement after commit would not detect rows orphaned by a table rebuild.
      const violations = yield* client`SELECT 1 FROM pragma_foreign_key_check LIMIT 1`
      if (Array.isReadonlyArrayNonEmpty(violations)) {
        return yield* failed(
          Array.join(
            Array.map(pending, (migration) => migration.step.name),
            ", "
          ),
          "Foreign key check failed after migration"
        )
      }
      yield* client.unsafe(`PRAGMA user_version = ${migrations.length}`)
      return true
    })
    return yield* Effect.acquireUseRelease(
      client.unsafe("PRAGMA foreign_keys = OFF"),
      () => client.withTransaction(upgrade),
      () => client.unsafe("PRAGMA foreign_keys = ON")
    )
  }).pipe(Effect.scoped)
  const upgraded = yield* Effect.repeat(attempt, { until: (done) => done, times: 4 })
  if (!upgraded) {
    return yield* DatabaseError.DatabaseError.make({
      reason: DatabaseError.DatabaseErrorReason.cases.Busy.make({ path: client.config.filename })
    })
  }
})
