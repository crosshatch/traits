import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as Schedule from "effect/Schedule"
import * as S from "effect/Schema"
import * as Semaphore from "effect/Semaphore"
import * as SqlClient from "effect/sql/SqlClient"
import * as SqlError from "effect/sql/SqlError"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"

const fileSystem = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.catchIf(operation, S.is(Database.DatabaseErrorReason.cases.FileSystem.fields.cause), (cause) =>
    Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.FileSystem.make({ cause }) })
  )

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
  fileSystem,
  Database.attempt
)

// oxlint-disable-next-line custom/no-single-use-module-bindings -- One semaphore must serialize every opening.
const opening = Semaphore.makeUnsafe(1)

/** The database in a directory, with its own connection even beside another database in the same layer graph. */
export const layerFromDirectory = (directory: string, options: Database.MigrationOptions) =>
  Effect.gen(function* () {
    const db = yield* client(directory)
    // Migrating takes the write lock, so concurrent CLI and MCP launches migrate a store only once.
    yield* Database.migrate(options).pipe(
      Effect.retry({
        while: (error) => SqlError.isSqlError(error) && error.reason._tag === "LockTimeoutError",
        times: 11,
        schedule: Schedule.spaced("50 millis")
      }),
      opening.withPermits(1),
      Effect.provideService(SqliteClient.SqliteClient, db),
      fileSystem,
      Database.attempt
    )
    return Context.make(SqliteClient.SqliteClient, db).pipe(Context.add(SqlClient.SqlClient, db))
  }).pipe(Layer.effectContext, Layer.fresh)

/** The repository's database, in its main checkout, which every worktree shares. */
export const layerFromGitRoot = GitRoot.use((git) =>
  Effect.succeed(layerFromDirectory(git.main ?? git.root, { backup: true }))
).pipe(Layer.unwrap)
