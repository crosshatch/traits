import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import { DatabaseProvider } from "../Database/index.ts"
import { layerConfiguration } from "../Preflight/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"

/** The database and the project lock kept in it, which each command opens after its preflight. */
export const layer = DatabaseProvider.use((database) =>
  Effect.succeed(ProjectLock.layer.pipe(Layer.provideMerge(database)))
).pipe(Layer.unwrap)

/** Baseline and prune use the project configuration without requiring provider credentials. */
export const layerConfigured = layer.pipe(Layer.provideMerge(layerConfiguration))
