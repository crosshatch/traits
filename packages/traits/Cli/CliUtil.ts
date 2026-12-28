import { Effect } from "effect"
import { TerminalCapabilities } from "effect/cli"

import * as TraitsSession from "../TraitsSession.ts"

export const canPrompt = Effect.gen(function* () {
  const { nested } = yield* TraitsSession.TraitsSession
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities
  return !nested && canPrompt
})
