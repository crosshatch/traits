import { Context, type FileSystem, type Layer, type Path } from "effect"

import type { GitRoot } from "../Git/GitRoot.ts"
import type { Database } from "./Database.ts"
import type { DatabaseError } from "./DatabaseError.ts"

/** The layer that opens the database of the checkout, which each entrypoint chooses. */
export class DatabaseProvider extends Context.Service<
  DatabaseProvider,
  Layer.Layer<Database, DatabaseError, GitRoot | FileSystem.FileSystem | Path.Path>
>()("traits/Database/DatabaseProvider") {}
