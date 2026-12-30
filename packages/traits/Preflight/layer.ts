import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"

import * as Agent from "../Agent/index.ts"
import { DatabaseProvider } from "../Database/index.ts"
import { prepare } from "./check.ts"
import { PreflightError } from "./PreflightError.ts"
import { Warnings } from "./Warnings.ts"

/** Keep the validated connection, configuration and model alive until the command finishes. */
export const layer = Effect.gen(function* () {
  const { issues, warnings, services, opened } = yield* prepare
  if (Array.isReadonlyArrayNonEmpty(issues)) {
    return yield* PreflightError.make({ issues })
  }
  if (services === undefined || Result.isFailure(opened)) {
    return yield* Effect.die("Preflight lost its setup issues")
  }
  return Layer.mergeAll(
    services,
    Layer.succeed(Warnings, warnings),
    opened.success.pipe(Layer.succeedContext, Layer.succeed(DatabaseProvider))
  )
}).pipe(Effect.withSpan("Preflight.layer"), Layer.unwrap)

/** Build the agent from the configuration validated for this invocation. */
export const layerAgent = Agent.layer.pipe(Layer.provideMerge(layer))
