import * as Array from "effect/Array"
import * as Config from "effect/Config"
import { identity } from "effect/Function"
import * as Option from "effect/Option"

import * as TruthyConfig from "./TruthyConfig.ts"

/** Whether this is continuous integration. CI decides when it is set. Otherwise, the variables of services that do not set it do: TeamCity, Azure Pipelines, AWS CodeBuild, Bamboo and GoCD. */
export const ci = Config.all({
  variable: Config.option(Config.String("CI")),
  truthy: TruthyConfig.make("CI"),
  services: Config.all(
    Array.map(
      ["TEAMCITY_VERSION", "TF_BUILD", "CODEBUILD_BUILD_ID", "bamboo_planKey", "GO_PIPELINE_LABEL"],
      TruthyConfig.make
    )
  )
}).pipe(Config.map((found) => (Option.isSome(found.variable) ? found.truthy : Array.some(found.services, identity))))
