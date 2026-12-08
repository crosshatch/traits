import type * as Lance from "@lancedb/lancedb"
import { Array, Effect, Record, Schema as S } from "effect"

import type { Vector } from "../util/Vector.ts"
import { tryVectorStore } from "./VectorStoreError.ts"

export type DistanceType = "l2" | "cosine" | "dot"

export interface SearchOptions {
  /** The most rows to give. Defaults to LanceDB's default of 10. */
  readonly limit?: number | undefined
  /** An SQL predicate rows must match, such as `title != 'Baking'`. */
  readonly where?: string | undefined
  /** The columns to give. Defaults to all. A vector search gives `_distance` with them only when it is one. */
  readonly select?: ReadonlyArray<string> | undefined
}

export interface VectorSearchOptions extends SearchOptions {
  /** The vector to search near. */
  readonly vector: Vector
  /** The column of vectors to search, when the table has more than one. */
  readonly column?: string | undefined
  /** How distance is measured. Defaults to the one the column's index was made with, or `l2`. */
  readonly distanceType?: DistanceType | undefined
  /** The least distance a row may be from the vector, inclusive. */
  readonly minDistance?: number | undefined
  /** The greatest distance a row may be from the vector, exclusive: how weak matches are dropped. */
  readonly maxDistance?: number | undefined
}

const applyOptions = <Q extends Lance.Query | Lance.VectorQuery>(query: Q, options: SearchOptions): Q => {
  if (options.where !== undefined) query.where(options.where)
  if (options.select !== undefined) query.select([...options.select])
  if (options.limit !== undefined) query.limit(options.limit)
  return query
}

const nearest = (table: Lance.Table, options: VectorSearchOptions) => {
  const query = table.vectorSearch([...options.vector])
  if (options.column !== undefined) query.column(options.column)
  if (options.distanceType !== undefined) query.distanceType(options.distanceType)
  if (options.minDistance !== undefined || options.maxDistance !== undefined) {
    query.distanceRange(options.minDistance, options.maxDistance)
  }
  return query
}

const run = <T extends S.Top>(schema: T, operation: string) => {
  const decode = S.decodeUnknownEffect(S.Array(schema))
  return (
    table: Lance.Table,
    query: { readonly toArray: () => Promise<Array<unknown>> },
    transform: (rows: Array<unknown>) => Array<unknown> = (rows) => rows
  ) => tryVectorStore(operation, () => query.toArray(), table.name).pipe(Effect.map(transform), Effect.flatMap(decode))
}

const withoutDistance = Array.map((row: unknown) =>
  Record.remove(row as Record.ReadonlyRecord<string, unknown>, "_distance")
)

/**
 * Searches a table for the rows whose vectors are nearest the one given, decoded by the schema given. Each row has its
 * `_distance` unless columns are selected without it, as LanceDB is to do itself: it is still asked for, so LanceDB does
 * not warn of the change, and then left out.
 */
export const vectorSearch = <T extends S.Top>(schema: T) => {
  const execute = run(schema, "search by vector")
  return Effect.fn("Embedding.vectorSearch")(function* (table: Lance.Table, options: VectorSearchOptions) {
    const query = nearest(table, options)
    if (options.select === undefined || Array.contains(options.select, "_distance")) {
      return yield* execute(table, applyOptions(query, options))
    }
    const select = [...options.select, "_distance"]
    return yield* execute(table, applyOptions(query, { ...options, select }), withoutDistance)
  })
}
