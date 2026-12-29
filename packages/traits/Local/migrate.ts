import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as S from "effect/Schema"
import * as SqlSchema from "effect/sql/SqlSchema"
import * as String from "effect/String"

import * as Database from "../Database/index.ts"

const definitions = SqlSchema.findAll({
  Request: S.Void,
  Result: S.Struct({ sql: S.String }),
  execute: () =>
    SqliteClient.SqliteClient.use(
      (client) =>
        client`SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY tbl_name, type DESC, name`
    )
})

/** Every column, foreign key and index, one to a row. Unlike the definitions, these are the same however a table came to its columns. */
const parts = SqlSchema.findAll({
  Request: S.Void,
  Result: S.Struct({ part: S.String }),
  execute: () =>
    SqliteClient.SqliteClient.use(
      (client) => client`
        WITH tables AS (SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%')
        SELECT json_array('column', tables.name, c.name, lower(c.type), c."notnull", c.dflt_value, c.pk) AS part
          FROM tables, pragma_table_info(tables.name) AS c
        UNION ALL
        SELECT json_array('foreign key', tables.name, f."from", f."table", f."to", f.on_update, f.on_delete)
          FROM tables, pragma_foreign_key_list(tables.name) AS f
        UNION ALL
        SELECT json_array('index', tables.name, iif(i.origin = 'c', i.name, NULL), i."unique", i.partial,
            (SELECT json_group_array(name) FROM (SELECT name FROM pragma_index_info(i.name) ORDER BY seqno)))
          FROM tables, pragma_index_list(tables.name) AS i
        ORDER BY part`
    )
})

const schema = Effect.all(
  {
    definitions: definitions().pipe(Effect.map(Array.map((row) => row.sql))),
    parts: parts().pipe(Effect.map(Array.map((row) => row.part)))
  },
  { concurrency: 1 }
).pipe(Effect.catchTags({ SchemaError: Database.invalidData }))

const apply = Effect.fn("migrate.apply")(function* (migration: Database.Migration) {
  const client = yield* SqliteClient.SqliteClient
  yield* Effect.forEach(migration.statements, (statement) => client.unsafe(statement), {
    concurrency: 1,
    discard: true
  }).pipe(
    Effect.mapError((cause) =>
      Database.DatabaseError.make({
        reason: Database.DatabaseErrorReason.cases.Migration.make({ name: migration.name, cause })
      })
    )
  )
})

/** Copies a database through a connection of its own, since the caller's transaction holds the other. */
const backup = Effect.fn("migrate.backup")(
  function* (filename: string, destination: string) {
    const client = yield* SqliteClient.make({ filename, readonly: true, disableWAL: true })
    yield* client.backup(destination)
  },
  Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make),
  Effect.scoped
)

/** Applies the migrations a database has not had, after copying one that already holds data. Its schema tells which those are, and a schema that no release had is refused. */
export const migrate = Effect.gen(function* () {
  const { config } = yield* SqliteClient.SqliteClient
  const migrations = yield* Database.Migrations
  // The schema of a new database, followed by the one each migration leaves behind.
  const known = yield* Effect.gen(function* () {
    const empty = yield* schema
    return yield* Effect.forEach(migrations, (migration) => Effect.andThen(apply(migration), schema), {
      concurrency: 1
    }).pipe(Effect.map(Array.prepend(empty)))
  }).pipe(
    Effect.provideServiceEffect(
      SqliteClient.SqliteClient,
      SqliteClient.make({ filename: ":memory:", disableWAL: true }).pipe(
        Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make)
      )
    ),
    Effect.scoped
  )
  const sameParts = Array.makeEquivalence(String.Equivalence)
  const actual = yield* schema
  const applied = yield* pipe(
    known,
    Array.findLastIndex((release) => sameParts(release.parts, actual.parts)),
    Option.match({
      onNone: () =>
        Database.DatabaseError.make({
          reason: Database.DatabaseErrorReason.cases.SchemaDrift.make({
            path: config.filename,
            actual: actual.definitions,
            expected: Array.lastNonEmpty(known).definitions
          })
        }),
      onSome: Effect.succeed
    })
  )
  const pending = Array.drop(migrations, applied)
  if (applied > 0 && Array.isReadonlyArrayNonEmpty(pending)) {
    yield* backup(config.filename, `${config.filename}-before-${pending[0].name}`)
  }
  yield* Effect.forEach(pending, apply, { concurrency: 1, discard: true })
})
