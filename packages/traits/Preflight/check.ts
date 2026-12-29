import { Array, Effect, Layer, Result } from "effect"

import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { agent } from "./agent.ts"
import { layerConfiguration } from "./configuration.ts"
import { database } from "./database.ts"
import { model } from "./model.ts"
import { type Need, Needs } from "./Needs.ts"
import { traits } from "./traits.ts"

/** Retain the resources we validate for this invocation only. */
export const prepare = Effect.gen(function* () {
  const rest = Effect.gen(function* () {
    const config = yield* CurrentTraitsConfig
    const { credentials, files } = yield* Effect.all(
      { credentials: model.pipe(Effect.flatMap(Layer.build), Effect.result), files: traits },
      { concurrency: "unbounded" }
    )
    const preludes: ReadonlyArray<Need> = Array.isReadonlyArrayNonEmpty(files.preludes)
      ? [{ label: `Running preludes (${Array.join(files.preludes, ", ")})`, permission: "read" }]
      : []
    const agents = yield* agent.pipe(Effect.updateService(Needs, Array.prependAll(preludes)))
    const issues = Result.isFailure(credentials) ? credentials.failure.issues : []
    return {
      services: Result.isSuccess(credentials)
        ? Layer.merge(Layer.succeed(CurrentTraitsConfig, config), Layer.succeedContext(credentials.success))
        : undefined,
      issues: [...issues, ...files.issues, ...agents.issues],
      warnings: [...files.warnings, ...agents.warnings]
    }
  }).pipe(
    Effect.provide(layerConfiguration),
    Effect.catchTags({ PreflightError: ({ issues }) => Effect.succeed({ services: undefined, issues, warnings: [] }) })
  )
  return yield* Effect.all([database, rest], { concurrency: "unbounded" }).pipe(
    Effect.map(([storage, { services, issues, warnings }]) => ({
      services,
      opened: storage.opened,
      issues: [...storage.issues, ...issues],
      warnings: [...storage.warnings, ...warnings]
    }))
  )
}).pipe(Effect.withSpan("Preflight.check"))

/** Startup diagnostics do not retain any of the checked resources. */
export const check = prepare.pipe(
  Effect.map(({ issues, warnings }) => ({ issues, warnings })),
  Effect.scoped
)
