import { Effect, Layer } from "effect"

import { DatabaseProvider } from "../Database/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"

/** The database and the project lock kept in it, which each command opens after its preflight. */
export const layer = DatabaseProvider.use((database) =>
  Effect.succeed(ProjectLock.layer.pipe(Layer.provideMerge(database)))
).pipe(Layer.unwrap)
