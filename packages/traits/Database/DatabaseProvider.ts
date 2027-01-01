import type * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Context from "effect/Context"
import type * as FileSystem from "effect/FileSystem"
import type * as Layer from "effect/Layer"
import type * as Path from "effect/Path"
import type * as UserDirectories from "effect/persistence/UserDirectories"
import type * as SqlClient from "effect/sql/SqlClient"

import type { GitRoot } from "../Git/index.ts"
import type { DatabaseError } from "./DatabaseError.ts"

/** The layer that opens the database of the checkout, which each entrypoint chooses. */
export class DatabaseProvider extends Context.Service<
  DatabaseProvider,
  Layer.Layer<
    SqliteClient.SqliteClient | SqlClient.SqlClient,
    DatabaseError,
    GitRoot | FileSystem.FileSystem | Path.Path | UserDirectories.UserDirectories
  >
>()("traits/Database/DatabaseProvider") {}
