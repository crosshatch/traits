import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"

import { GitFiles } from "../Git/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { CurrentTraitsLock } from "../TraitsLock/index.ts"
import { agent } from "./agent.ts"
import { layerConfiguration } from "./configuration.ts"
import { database } from "./database.ts"
import { model } from "./model.ts"
import { Needs } from "./Needs.ts"
import { traits } from "./traits.ts"

/** Retain the resources we validate for this invocation only. */
export const prepare = Effect.gen(function* () {
  const rest = Effect.gen(function* () {
    const config = yield* CurrentTraitsConfig
    const traitsLock = yield* CurrentTraitsLock
    const listing = yield* GitFiles.CurrentListing
    const { credentials, files } = yield* Effect.all(
      { credentials: model.pipe(Effect.flatMap(Layer.build), Effect.result), files: traits },
      { concurrency: "unbounded" }
    )
    const { issues, warnings } = yield* agent.pipe(
      Effect.updateService(
        Needs,
        Array.prependAll(
          Array.isReadonlyArrayNonEmpty(files.preludes)
            ? [`Running preludes (${Array.join(files.preludes, ", ")})`]
            : []
        )
      )
    )
    return {
      services: Result.isSuccess(credentials)
        ? Layer.mergeAll(
            Layer.succeed(CurrentTraitsConfig, config),
            Layer.succeed(CurrentTraitsLock, traitsLock),
            Layer.succeed(GitFiles.CurrentListing, listing),
            Layer.succeedContext(credentials.success)
          )
        : undefined,
      issues: [...(Result.isFailure(credentials) ? credentials.failure.issues : []), ...files.issues, ...issues],
      warnings: [...files.warnings, ...warnings]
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
