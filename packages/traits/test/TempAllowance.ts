import { NodeServices } from "@effect/platform-node"
import { Effect, FileSystem, Layer } from "effect"

import { AllowanceLimit } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsSession from "../TraitsSession.ts"

export const database = Database.layer.pipe(
  Layer.provideMerge(
    Layer.effect(
      GitRoot,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const root = yield* fs.makeTempDirectoryScoped()
        return { root, main: undefined }
      })
    )
  )
)

const seeded = (limit?: number) =>
  Layer.effectDiscard(
    limit === undefined
      ? Effect.void
      : AllowanceStore.AllowanceStore.use((allowance) => allowance.set(undefined, AllowanceLimit.make(limit)))
  ).pipe(Layer.provideMerge(AllowanceStore.layer))

/** The allowance of a database of its own in a temporary directory. */
export const layer = (limit?: number) =>
  seeded(limit).pipe(
    Layer.provide(database),
    Layer.provideMerge(TraitsSession.layer),
    Layer.provide(NodeServices.layer),
    // Keep the test allowance independent of any assessment database already in scope.
    Layer.fresh
  )
