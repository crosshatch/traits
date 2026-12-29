import { Effect } from "effect"
import { TerminalCapabilities } from "effect/cli"

import * as TraitsSession from "../TraitsSession.ts"

export const canPrompt = Effect.gen(function* () {
  const { nested } = yield* TraitsSession.TraitsSession
  return yield* TerminalCapabilities.TerminalCapabilities.useSync((capabilities) => !nested && capabilities.canPrompt)
})
