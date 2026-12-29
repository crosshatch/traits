import { Effect, FileSystem, Layer, pipe, Schema as S } from "effect"

import { AllowanceStore } from "../Allowance/index.ts"
import { Database } from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import type { ModelProvider } from "../Provider/index.ts"
import type { Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"

const root = Layer.effect(
  GitRoot,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    return yield* fs.makeTempDirectoryScoped().pipe(Effect.map((root) => ({ root, main: undefined })))
  })
)

/** A project configuration whose decision model belongs to `provider`. */
export const layerConfig = (provider: ModelProvider, fields: Partial<typeof TraitsConfig.TraitsConfig.Encoded> = {}) =>
  Layer.effect(
    TraitsConfig.CurrentTraitsConfig,
    pipe({ ...fields, models: { decision: `${provider}/example` as const } }, S.decodeEffect(TraitsConfig.TraitsConfig))
  )

export const layerDatabase = LocalDatabase.layerFromGitRoot.pipe(Layer.provideMerge(root))

/** A database of its own in a temporary directory, with the allowance set to `limit`. */
export const layer = (limit?: Money.UsdLimit) =>
  Layer.effectDiscard(limit === undefined ? Effect.void : AllowanceStore.set(undefined, limit)).pipe(
    Layer.provideMerge(Layer.mergeAll(LocalDatabase.layerFromGitRoot.pipe(Layer.provide(root)), TraitsSession.layer)),
    // Each use gets a database of its own.
    Layer.fresh
  )

/** Clears the spending and allowance of the database in scope, then sets the allowance to `limit`. */
export const reset = Effect.fn("TempAllowance.reset")(function* (limit: Money.UsdLimit | undefined) {
  const db = yield* Database
  yield* db.delete(T.usage)
  yield* db.delete(T.allowances)
  if (limit !== undefined) {
    yield* AllowanceStore.set(undefined, limit)
  }
}, Effect.orDie)
