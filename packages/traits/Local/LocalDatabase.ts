import { SqliteClient } from "@effect/sql-sqlite-node"
import { Effect, FileSystem, Layer, Path, Schema as S } from "effect"
import { Reactivity } from "effect/reactivity"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"

const stat = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
})

/** The SQLite client of the database in a directory. */
export const clientAt = (directory: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const file = path.join(directory, Database.filename)
    const existing = yield* stat(file)
    if (existing !== undefined && existing.type !== "File")
      return yield* Database.DatabaseError.make({
        reason: Database.DatabaseErrorReason.cases.NotRegularFile.make({ path: file })
      })
    return yield* SqliteClient.make({ filename: file, disableWAL: true, busyTimeout: "5 seconds" }).pipe(
      Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make)
    )
  }).pipe(
    Effect.catchIf(S.is(Database.DatabaseErrorReason.cases.FileSystem.fields.cause), (cause) =>
      Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.FileSystem.make({ cause }) })
    ),
    Database.attempt,
    Layer.effect(SqliteClient.SqliteClient)
  )

/** The database in a directory, with its own connection even beside another database in the same layer graph. */
export const layerAt = (directory: string) => Layer.fresh(Database.layer).pipe(Layer.provide(clientAt(directory)))

/** The repository's database, in its main checkout, which every worktree shares. */
export const layerFromGitRoot = GitRoot.use(({ root, main }) => Effect.succeed(layerAt(main ?? root))).pipe(
  Layer.unwrap
)
