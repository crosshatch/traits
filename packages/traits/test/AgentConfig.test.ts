import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Schema as S } from "effect"

import { AgentConfig, resolve } from "../TraitsConfig/AgentConfig.ts"
import { TraitsConfig } from "../TraitsConfig/TraitsConfig.ts"

describe("agent configuration", () => {
  it.effect("resolves the three non-interactive presets and rejects unknown names", () =>
    Effect.gen(function* () {
      const decode = S.decodeEffect(AgentConfig)
      const opencode = yield* decode("opencode")
      const claude = yield* decode("claude")
      const codex = yield* decode("codex")
      assert.deepEqual(resolve(opencode), { command: "opencode", args: ["run"] })
      assert.deepEqual(resolve(claude), { command: "claude", args: ["--print"] })
      assert.deepEqual(resolve(codex), { command: "codex", args: ["exec", "-"] })
      assert.isFalse(S.is(AgentConfig)("unknown"))
    })
  )

  it.effect("preserves custom commands, timeouts and default arguments", () =>
    Effect.gen(function* () {
      const custom = yield* S.decodeEffect(AgentConfig)({ command: "wrapper", timeout: "1 minute" })
      assert.deepEqual(resolve(custom), { command: "wrapper", args: [], timeout: Duration.minutes(1) })
    })
  )

  it.effect("accepts a preset in the project configuration", () =>
    Effect.gen(function* () {
      const config = yield* S.decodeEffect(TraitsConfig)({
        version: "1.0.0",
        models: { decision: "openai/example" },
        agent: "claude"
      })
      assert.strictEqual(config.agent, "claude")
    })
  )
})
