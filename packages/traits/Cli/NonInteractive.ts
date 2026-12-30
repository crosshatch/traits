import * as TerminalCapabilities from "effect/cli/TerminalCapabilities"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import * as TraitsEnv from "../TraitsEnv.ts"

export const layer = Layer.effect(
  TerminalCapabilities.TerminalCapabilities,
  Effect.gen(function* () {
    const capabilities = yield* TerminalCapabilities.TerminalCapabilities
    return yield* TraitsEnv.TraitsEnv.useSync((env) => (env.ci ? { ...capabilities, canPrompt: false } : capabilities))
  })
)
