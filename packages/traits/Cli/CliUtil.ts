import { Effect } from "effect"
import { TerminalCapabilities } from "effect/cli"

import * as TraitsSession from "../TraitsSession.ts"

export const canPrompt = Effect.gen(function* () {
  const { inherited } = yield* TraitsSession.TraitsSession
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities
  return !inherited && canPrompt
})
