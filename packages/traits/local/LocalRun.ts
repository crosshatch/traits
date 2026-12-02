import { Effect } from "effect"

import * as Imports from "./Imports/Imports.ts"
import * as LocalProjectFiles from "./LocalProjectFiles.ts"
import * as Segmentation from "./Segmentation/Segmentation.ts"
import * as TraitsConfig from "./TraitsConfig/TraitsConfig.ts"

/** What a run of the workspace's traits is handed, by the configuration as it is now: the project's files, less those it excludes, how they are divided into segments, and how their imports are read. The configuration is returned with them, for what else it says, such as which model to ask. */
export const prepare = Effect.gen(function* () {
  const config = yield* TraitsConfig.load
  const files = yield* LocalProjectFiles.make(config.exclude)
  return { config, files, segmentation: Segmentation.prepare(config.segmentation), imports: Imports.prepare }
}).pipe(Effect.withSpan("LocalRun.prepare"))
