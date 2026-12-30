import { assert, it } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"

import * as CiConfig from "../util/CiConfig.ts"

const detect = (variables: Record<string, string>) =>
  CiConfig.ci.pipe(Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown(variables)))

it.effect("recognizes CI by its variable, else by those of services that do not set it", () =>
  Effect.gen(function* () {
    const detected = yield* Effect.all(
      {
        none: detect({}),
        ci: detect({ CI: "true" }),
        teamCity: detect({ TEAMCITY_VERSION: "2026.1" }),
        azurePipelines: detect({ TF_BUILD: "True" }),
        codeBuild: detect({ CODEBUILD_BUILD_ID: "project:1" }),
        bamboo: detect({ bamboo_planKey: "BAM-MAIN" }),
        goCd: detect({ GO_PIPELINE_LABEL: "1" }),
        turnedOff: detect({ CI: "false", TF_BUILD: "True" })
      },
      { concurrency: 1 }
    )
    assert.deepEqual(detected, {
      none: false,
      ci: true,
      teamCity: true,
      azurePipelines: true,
      codeBuild: true,
      bamboo: true,
      goCd: true,
      turnedOff: false
    })
  })
)
