import { Effect, Layer, Option } from "effect"

import { AllowanceStore } from "../Allowance/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import * as Database from "../Database/index.ts"
import { Journal } from "../Evolution/index.ts"
import * as GitRoot from "../Git/GitRoot.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as EnvFile from "./EnvFile.ts"
import * as Store from "./Store.ts"

// Embedders may supply their own services before the CLI resolves its local defaults.
const assessments = AssessmentStore.AssessmentStore.pipe(
  Effect.serviceOption,
  Effect.map(
    Option.match({
      onNone: () => AssessmentStore.layer,
      onSome: (store) => Layer.succeed(AssessmentStore.AssessmentStore, store)
    })
  ),
  Layer.unwrap
)
const database = Database.Database.pipe(
  Effect.serviceOption,
  Effect.map(
    Option.match({
      onNone: () => Database.layer,
      onSome: (db) => Layer.succeed(Database.Database, db)
    })
  ),
  Layer.unwrap
)

/** The Git root, the database and the stores kept in it. */
export const services = Layer.mergeAll(assessments, Journal.layerFromFs, AllowanceStore.layer).pipe(
  Layer.provideMerge(Store.layer),
  Layer.provideMerge(ProjectLock.layer),
  Layer.provideMerge([database, TraitsSession.layer]),
  Layer.provideMerge(GitRoot.layer)
)

/** The Git root, with the variables of the dotenv file found from it. */
export const environment = (dotenv?: string) => EnvFile.layer(dotenv).pipe(Layer.provideMerge(GitRoot.layer))
