import { assert, describe, it } from "@effect/vitest"
import { ConfigProvider, Effect, Layer, Path } from "effect"
import { TerminalCapabilities } from "effect/cli"
import { UserDirectories } from "effect/persistence"

import * as NonInteractive from "../Cli/NonInteractive.ts"
import * as TraitsEnv from "../TraitsEnv.ts"

const canPrompt = (env: Record<string, string>) =>
  TerminalCapabilities.TerminalCapabilities.pipe(
    Effect.map((capabilities) => capabilities.canPrompt),
    Effect.provide(
      NonInteractive.layer.pipe(Layer.provide(TraitsEnv.layer), Layer.provide([Path.layer, UserDirectories.layer]))
    ),
    Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
      canColor: true,
      canAnimate: true,
      canPrompt: true
    }),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env }))
  )

describe("non-interactive terminals", () => {
  it.effect("never prompts in CI, even when the terminal could", () =>
    Effect.gen(function* () {
      const results = yield* Effect.forEach(
        [{ CI: "true" }, { CI: "1" }, {}, { CI: "false" }, { CI: "0" }],
        canPrompt,
        { concurrency: "unbounded" }
      )
      assert.deepEqual(results, [false, false, true, true, true])
    })
  )
})
