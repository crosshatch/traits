import { Array, Config, Effect, Layer, Option, String } from "effect"
import { TerminalCapabilities } from "effect/cli"

export const layer = Layer.effect(
  TerminalCapabilities.TerminalCapabilities,
  Effect.gen(function* () {
    const capabilities = yield* TerminalCapabilities.TerminalCapabilities
    const ci = yield* Config.String("CI").pipe(Config.option, Effect.orDie)
    const isCi = Option.exists(ci, (value) => !Array.contains(["", "0", "false"], String.toLowerCase(value)))
    return isCi ? { ...capabilities, canPrompt: false } : capabilities
  })
)
