import { Array, Effect, Layer } from "effect"

import { check } from "./check.ts"
import { configuration } from "./configuration.ts"
import { model } from "./model.ts"
import { PreflightError } from "./PreflightError.ts"
import { Warnings } from "./Warnings.ts"

/**
 * Provides the configuration, the decision model and the warnings once the setup passes the check. Fails with every
 * issue that has to be fixed.
 */
export const layer = Effect.gen(function* () {
  const { issues, warnings } = yield* check
  if (Array.isReadonlyArrayNonEmpty(issues)) return yield* PreflightError.make({ issues })
  return Layer.mergeAll(Layer.unwrap(model), Layer.succeed(Warnings, warnings)).pipe(Layer.provideMerge(configuration))
}).pipe(Effect.withSpan("Preflight.layer"), Layer.unwrap)
