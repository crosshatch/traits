import { Array, Effect, FileSystem, Path, Predicate } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import { TraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

const { ConfigMissing, ConfigInvalid, LockInvalid } = PreflightErrorReason.cases

/** Fails with every reason the project's setup keeps Traits from running, before anything else is attempted. */
export const run = Effect.fn("Preflight.run")(function* (options: {
  /** The Traits configuration file, relative to the workspace root or given as an absolute path. */
  readonly config: string
}) {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const store = yield* TraitsLock.TraitsLockStore
  const config = path.resolve(root, options.config)
  const configReason = fs.readFileString(config).pipe(
    Effect.flatMap(JsonString.decode(TraitsConfig)),
    Effect.as(undefined),
    Effect.catchTag("SchemaError", (cause) => Effect.succeed(ConfigInvalid.make({ path: config, cause }))),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(ConfigMissing.make({ path: config })))
  )
  const lockReason = store.read.pipe(
    Effect.as(undefined),
    Effect.catchTag("SchemaError", (cause) =>
      Effect.succeed(LockInvalid.make({ path: path.join(root, TraitsLock.filename), cause }))
    )
  )
  const reasons = yield* Effect.all([configReason, lockReason], { concurrency: "unbounded" }).pipe(
    Effect.map(Array.filter(Predicate.isNotUndefined))
  )
  if (Array.isReadonlyArrayNonEmpty(reasons)) {
    return yield* PreflightError.make({ reasons })
  }
})
