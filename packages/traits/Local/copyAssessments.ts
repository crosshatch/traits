import { getTableColumns, getTableName } from "drizzle-orm"
import type { SQLiteTable } from "drizzle-orm/sqlite-core"
import { Array, Effect, FileSystem, Path, Record } from "effect"

import { Database } from "../Database/index.ts"
import { T } from "../Tables/index.ts"

/** Copy saved assessments from a read-only source database into the current one. */
export const copyAssessments = Effect.fn("Local.copyAssessments")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const stat = yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
  if (stat?.type !== "File") return
  const path = yield* Path.Path
  const source = yield* path.toFileUrl(file)
  source.searchParams.set("mode", "ro")
  const { $client: client } = yield* Database
  yield* client.unsafe("ATTACH DATABASE ? AS shared", [source.href])
  yield* Effect.gen(function* () {
    const tables: ReadonlyArray<SQLiteTable> = [T.models, T.assessments, T.segments]
    for (const table of tables) {
      const name = `"${getTableName(table)}"`
      const columns = Array.join(
        Array.map(Record.values(getTableColumns(table)), (column) => `"${column.name}"`),
        ", "
      )
      yield* client.unsafe(`INSERT OR IGNORE INTO main.${name} (${columns}) SELECT ${columns} FROM shared.${name}`)
    }
  }).pipe(client.withTransaction, Effect.ensuring(Effect.ignore(client.unsafe("DETACH DATABASE shared"))))
})
