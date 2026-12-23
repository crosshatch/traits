import type { DatabaseSync } from "node:sqlite"

import { NodeServices } from "@effect/platform-node"
import { snapshot } from "@traits/alchemy/Snapshot"
import type { Query, Value } from "@traits/alchemy/Store"
import { Effect } from "effect"

export const migrations: Effect.Success<typeof snapshot> = await Effect.runPromise(
  snapshot.pipe(Effect.provide(NodeServices.layer))
)

export const storageFor = (db: DatabaseSync) => {
  const query: Query = (sql, ...params) => db.prepare(sql).all(...params) as Array<Record<string, Value>>
  const transactionSync = <A>(run: () => A) => {
    db.exec("BEGIN")
    try {
      const value = run()
      db.exec("COMMIT")
      return value
    } catch (cause) {
      db.exec("ROLLBACK")
      throw cause
    }
  }
  const sql = {
    exec: (statement: string) => {
      const rows = query(statement)
      return { toArray: () => rows }
    }
  }
  return { sql, transactionSync, query }
}
