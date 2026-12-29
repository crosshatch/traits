import { Effect, Layer } from "effect"
import { TerminalCapabilities } from "effect/cli"

import * as TraitsEnv from "../TraitsEnv.ts"

export const layer = Layer.effect(
  TerminalCapabilities.TerminalCapabilities,
  Effect.gen(function* () {
    const capabilities = yield* TerminalCapabilities.TerminalCapabilities
    return yield* TraitsEnv.TraitsEnv.useSync((env) => (env.ci ? { ...capabilities, canPrompt: false } : capabilities))
  })
)
