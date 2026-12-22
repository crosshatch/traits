import { Array, Effect, Layer } from "effect"

import { agent } from "./agent.ts"
import { configuration } from "./configuration.ts"
import { database } from "./database.ts"
import { model } from "./model.ts"
import { type Need, Needs } from "./Needs.ts"
import { traits } from "./traits.ts"

/** Every issue found in the project's setup, without asking a model or running an agent. */
export const check = Effect.gen(function* () {
  const storage = yield* database
  const rest = yield* Effect.gen(function* () {
    const credentials = yield* model.pipe(
      Effect.flatMap(Layer.build),
      Effect.scoped,
      Effect.as([]),
      Effect.catchTags({ PreflightError: ({ issues }) => Effect.succeed(issues) })
    )
    const files = yield* traits
    const preludes: ReadonlyArray<Need> = Array.isReadonlyArrayNonEmpty(files.preludes)
      ? [{ label: `Running preludes (${Array.join(files.preludes, ", ")})`, permission: "read" }]
      : []
    const agents = yield* agent.pipe(Effect.updateService(Needs, Array.prependAll(preludes)))
    return { issues: [...credentials, ...files.issues, ...agents.issues], warnings: agents.warnings }
  }).pipe(
    Effect.provide(configuration),
    Effect.catchTags({ PreflightError: ({ issues }) => Effect.succeed({ issues, warnings: [] }) })
  )
  return {
    issues: [...storage.issues, ...rest.issues],
    warnings: [...storage.warnings, ...rest.warnings]
  }
}).pipe(Effect.withSpan("Preflight.check"))
