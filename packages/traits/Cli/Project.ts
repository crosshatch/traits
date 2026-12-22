import { Layer } from "effect"

import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import * as Database from "../Database/index.ts"
import { Journal } from "../Evolution/index.ts"
import * as GitRoot from "../Git/GitRoot.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as EnvFile from "./EnvFile.ts"

/** The Git root, the database and the stores kept in it. */
export const services = Layer.mergeAll(AssessmentStore.layer, Journal.layerFromFs, AllowanceStore.layer).pipe(
  Layer.provideMerge(ProjectLock.layer),
  Layer.provideMerge([Database.layer, TraitsSession.layer]),
  Layer.provideMerge(GitRoot.layer)
)

/** The Git root, with the variables of the dotenv file found from it. */
export const environment = (dotenv?: string) => EnvFile.layer(dotenv).pipe(Layer.provideMerge(GitRoot.layer))
