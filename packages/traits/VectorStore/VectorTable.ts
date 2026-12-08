import type * as Lance from "@lancedb/lancedb"
import { Effect } from "effect"

import { VectorDatabase } from "./VectorDatabase.ts"
import { tryVectorStore, type VectorStoreError } from "./VectorStoreError.ts"

/** The rows of a table, as given to LanceDB: a column named `vector` is taken as the table's vectors. */
export type Rows = ReadonlyArray<Record<string, unknown>>

const scoped = (acquire: Effect.Effect<Lance.Table, VectorStoreError>) =>
  Effect.acquireRelease(acquire, (table) => Effect.sync(() => table.close()))

/**
 * Creates a table of the rows given, and opens it until the scope closes. With `mode: "overwrite"` any table of that name
 * is replaced; with `mode: "exist_ok"` one is opened instead.
 */
export const create = Effect.fnUntraced(function* (
  name: string,
  rows: Rows,
  options?: Partial<Lance.CreateTableOptions>
) {
  const { connection } = yield* VectorDatabase
  return yield* scoped(tryVectorStore("create the table", () => connection.createTable(name, [...rows], options), name))
})

/** Opens a table until the scope closes. */
export const open = Effect.fnUntraced(function* (name: string) {
  const { connection } = yield* VectorDatabase
  return yield* scoped(tryVectorStore("open the table", () => connection.openTable(name), name))
})

/** Adds rows to a table, replacing those already in it that match one on the columns given. */
export const upsert = (table: Lance.Table, on: string | ReadonlyArray<string>, rows: Rows) =>
  tryVectorStore(
    "upsert rows",
    () =>
      table
        .mergeInsert(typeof on === "string" ? on : [...on])
        .whenMatchedUpdateAll()
        .whenNotMatchedInsertAll()
        .execute([...rows]),
    table.name
  )

/** Removes the rows of a table that match an SQL predicate, such as `id = 1`. */
export const remove = (table: Lance.Table, predicate: string) =>
  tryVectorStore("remove rows", () => table.delete(predicate), table.name)
