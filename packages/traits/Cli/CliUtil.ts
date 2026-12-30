import * as TerminalCapabilities from "effect/cli/TerminalCapabilities"
import * as Effect from "effect/Effect"

import * as TraitsSession from "../TraitsSession.ts"

export const canPrompt = Effect.gen(function* () {
  const { nested } = yield* TraitsSession.TraitsSession
  return yield* TerminalCapabilities.TerminalCapabilities.useSync((capabilities) => !nested && capabilities.canPrompt)
})
