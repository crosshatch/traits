import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as S from "effect/Schema"
import * as Semaphore from "effect/Semaphore"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { relations } from "../Tables/index.ts"

const client = Effect.fn("LocalDatabase.client")(
  function* (directory: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const file = path.join(directory, Database.filename)
    const existing = yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
    if (existing !== undefined && existing.type !== "File") {
      return yield* Database.DatabaseError.make({
        reason: Database.DatabaseErrorReason.cases.NotRegularFile.make({ path: file })
      })
    }
    return yield* SqliteClient.make({ filename: file, disableWAL: true, busyTimeout: "5 seconds" }).pipe(
      Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make)
    )
  },
  Effect.catchIf(S.is(Database.DatabaseErrorReason.cases.FileSystem.fields.cause), (cause) =>
    Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.FileSystem.make({ cause }) })
  ),
  Database.attempt
)

/** The SQLite client of the database in a directory. */
export const layerClientFromDirectory = (directory: string) =>
  Layer.effect(SqliteClient.SqliteClient, client(directory))

// oxlint-disable-next-line custom/no-single-use-module-bindings -- One semaphore must serialize every opening.
const opening = Semaphore.makeUnsafe(1)

/** The Drizzle database over the supplied client, brought to the last of the migrations. */
const database = Effect.fnUntraced(function* (migrations: ReadonlyArray<Database.Migration>) {
  const db = yield* SqliteDrizzle.makeWithDefaults({ relations })
  // Migrating takes the write lock, so concurrent CLI and MCP launches migrate a store only once.
  yield* Database.migrate(migrations).pipe(opening.withPermits(1))
  return db
}, Database.attempt)

/** The database in a directory, with its own connection even beside another database in the same layer graph. Tests pass migrations of their own. */
export const layerFromDirectory = (directory: string, migrations = Database.migrations) =>
  database(migrations).pipe(
    Layer.effect(Database.Database),
    Layer.fresh,
    Layer.provide(layerClientFromDirectory(directory))
  )

/** The repository's database, in its main checkout, which every worktree shares. */
export const layerFromGitRoot = GitRoot.use((git) => Effect.succeed(layerFromDirectory(git.main ?? git.root))).pipe(
  Layer.unwrap
)
