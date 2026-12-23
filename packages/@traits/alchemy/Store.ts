import {
  applySqlMigrationSnapshot,
  makeSyncSqlExecutor,
  type NativeSyncSqlStorage,
  type SqlMigrationSnapshot
} from "@alchemy.run/sql/Migrations/Embedded"
import { getTableName } from "drizzle-orm"
import { Array, Effect, Schema as S, String, Record } from "effect"
import { Batch } from "traits/Database/Batch.ts"

import * as schema from "./schema.ts"

export type Value = string | number | null
export type Query = (sql: string, ...params: Array<Value>) => Array<Record<string, Value>>

/** Run before exposing the object. Alchemy commits each file with its history row. */
export const migrate = (storage: NativeSyncSqlStorage, snapshot: SqlMigrationSnapshot) =>
  Effect.runSync(applySqlMigrationSnapshot(snapshot, makeSyncSqlExecutor(storage)))

// Only single statements. Match the complete quoted write target emitted by Drizzle,
// never a prefix or a schema-qualified name. DDL and migration bookkeeping stay private.
const tables = new Set<string>(Array.map(Record.values(schema), (table) => getTableName(table)))
const permitted = (sql: string) => {
  if (String.includes(sql, "\0") || /;|--|\/\*|__alchemy_|sqlite_|pragma_/iu.test(sql)) return false
  if (String.startsWith(sql, "select ")) return true
  const table = /^(?:insert into|update|delete from) "(?<table>[a-zA-Z0-9_]+)"(?= *\(| set | where |$)/u.exec(sql)
    ?.groups?.table
  return table !== undefined && tables.has(table)
}

const isBatch = S.is(Batch)

export const make = (query: Query, transaction: <A>(run: () => A) => A) => (request: Request) =>
  request
    .json()
    .catch(() => undefined)
    .then((body: unknown) => {
      if (!isBatch(body) || !Array.every(body, ({ sql }) => permitted(sql))) return new Response(null, { status: 400 })
      try {
        const rows = transaction(() => Array.map(body, ({ sql, params }) => query(sql, ...params)))
        return Response.json(rows)
      } catch {
        return new Response(null, { status: 500 })
      }
    })
