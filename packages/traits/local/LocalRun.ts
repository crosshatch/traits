import { Effect } from "effect"

import * as LocalProjectFiles from "./LocalProjectFiles.ts"
import * as Segmentation from "./Segmentation/Segmentation.ts"
import * as TraitsConfig from "./TraitsConfig/TraitsConfig.ts"

/** What a run of the workspace's traits is handed, by the configuration as it is now: the project's files, less those it excludes and, unless the configuration or includeGenerated says to check them, those that are generated, and how they are divided into segments. The configuration is returned with them, for what else it says, such as which model to ask. */
export const prepareWith = Effect.fn("LocalRun.prepare")(function* (options: { readonly includeGenerated: boolean }) {
  const config = yield* TraitsConfig.load
  const files = yield* LocalProjectFiles.make(config.exclude, {
    includeGenerated: options.includeGenerated || config.includeGenerated
  })
  return { config, files, segmentation: Segmentation.prepare(config.segmentation) }
})

/** What a run is handed, as prepareWith says, with generated files skipped unless the configuration says to check them. */
export const prepare = prepareWith({ includeGenerated: false })
