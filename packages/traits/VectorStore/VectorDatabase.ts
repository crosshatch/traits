import * as Lance from "@lancedb/lancedb"
import { Context, Effect, Layer, Stream } from "effect"

import { tryVectorStore, VectorStoreError } from "./VectorStoreError.ts"

/** A LanceDB database that vectors are kept in. */
export class VectorDatabase extends Context.Service<
  VectorDatabase,
  {
    /** The open connection to the database. */
    readonly connection: Lance.Connection
  }
>()("traits/VectorStore/VectorDatabase") {}

export const layer = (uri: string, options?: Partial<Lance.ConnectionOptions>) =>
  Effect.acquireRelease(
    tryVectorStore("connect", () => Lance.connect(uri, options)),
    (connection) => Effect.sync(() => connection.close())
  ).pipe(
    Effect.map((connection) => VectorDatabase.of({ connection })),
    Layer.effect(VectorDatabase)
  )

/** The names of the database's tables, in lexicographical order, read a page at a time. */
export const tables = VectorDatabase.use(({ connection }) =>
  Effect.succeed(
    Stream.fromAsyncIterable(connection.listTables(), (cause) =>
      VectorStoreError.make({ operation: "list tables", cause })
    )
  )
).pipe(Stream.unwrap)
