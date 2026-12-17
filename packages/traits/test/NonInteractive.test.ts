import { assert, describe, it } from "@effect/vitest"
import { ConfigProvider, Effect } from "effect"
import { TerminalCapabilities } from "effect/cli"

import * as NonInteractive from "../Cli/NonInteractive.ts"

const canPrompt = (env: Record<string, string>) =>
  TerminalCapabilities.TerminalCapabilities.pipe(
    Effect.map(({ canPrompt }) => canPrompt),
    Effect.provide(NonInteractive.layer),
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
      const environments = [{ CI: "true" }, { CI: "1" }, {}, { CI: "false" }, { CI: "0" }]
      const results = yield* Effect.forEach(environments, canPrompt, { concurrency: "unbounded" })
      assert.deepEqual(results, [false, false, true, true, true])
    })
  )
})
