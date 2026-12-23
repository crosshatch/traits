import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Config, Effect, Layer } from "effect"
import { AllowanceStore } from "traits/Allowance/index.ts"
import { program } from "traits/Cli/program.ts"
import * as Database from "traits/Database/index.ts"

import * as GitHubIdentity from "./GitHubIdentity.ts"

Effect.gen(function* () {
  const origin = yield* Config.String("TRAITS_ACTION_STORE_URL").pipe(Config.withDefault(""))
  const directory = yield* Config.NonEmptyString("TRAITS_ACTION_ALLOWANCE_DIR")
  const db = yield* Database.openAt(directory)
  const check = program.pipe(Effect.provideService(AllowanceStore.Storage, { directory, db }))
  if (origin === "") return yield* check
  const assessments = Database.Sqlite.remote(origin).pipe(Layer.provide(GitHubIdentity.layer(origin)))
  return yield* check.pipe(Effect.provideService(Database.Database, db), Effect.provide(assessments))
}).pipe(Effect.scoped, Effect.provide(NodeServices.layer), NodeRuntime.runMain)
