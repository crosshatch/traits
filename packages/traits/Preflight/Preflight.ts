import { Array, Effect, Path, Predicate } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

const { ConfigMissing, ConfigInvalid, LockInvalid } = PreflightErrorReason.cases

/** Fails with every reason the project's setup keeps Traits from running, before anything else is attempted. */
export const run = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const path = yield* Path.Path
  const store = yield* TraitsLock.TraitsLockStore
  const config = path.join(root, TraitsConfig.filename)
  const configReason = TraitsConfig.load.pipe(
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
}).pipe(Effect.withSpan("Preflight.run"))
