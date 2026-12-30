import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import * as Database from "../../../Database/index.ts"
import { LocalDatabase } from "../../../Local/index.ts"
import { relations, T } from "../../../Tables/index.ts"
import { T as EmbeddingT } from "../Tables/index.ts"

const database = Effect.gen(function* () {
  const client = yield* SqliteClient.SqliteClient
  const db = yield* SqliteDrizzle.makeWithDefaults({ relations })
  yield* Effect.gen(function* () {
    const existing = yield* client`SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'embeddings'`
    if (Array.isReadonlyArrayNonEmpty(existing)) {
      return
    }
    const { generateDrizzleJson, generateMigration } = yield* Effect.promise(() => import("drizzle-kit/payload/sqlite"))
    const [empty, current] = yield* Effect.all(
      [
        Effect.promise(() => generateDrizzleJson({})),
        Effect.promise(() => generateDrizzleJson({ ...T, ...EmbeddingT }))
      ],
      { concurrency: "unbounded" }
    )
    const statements = yield* Effect.promise(() => generateMigration(empty, current))
    yield* Effect.forEach(statements, (statement) => client.unsafe(statement), { discard: true, concurrency: 1 })
  }).pipe(client.withTransaction)
  return db
}).pipe(Database.attempt, Layer.effect(Database.Database))

/**
 * A new database in a directory, holding the project's tables and the embeddings table beside them. The project's own
 * database has no embeddings table and refuses to open with one, so anything here that saves embeddings runs on this.
 */
export const layerFromDirectory = (directory: string) =>
  Layer.fresh(database).pipe(Layer.provide(LocalDatabase.layerClientFromDirectory(directory)))
