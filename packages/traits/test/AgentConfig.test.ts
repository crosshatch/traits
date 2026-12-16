import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Schema as S } from "effect"

import { AgentConfig, AgentPreset, presets } from "../TraitsConfig/AgentConfig.ts"
import { TraitsConfig } from "../TraitsConfig/TraitsConfig.ts"

describe("agent configuration", () => {
  it("defines read and edit arguments for every preset", () => {
    for (const name of AgentPreset.literals) {
      const preset = presets[name]
      assert.isTrue(S.is(AgentConfig)(preset))
      assert.isArray(preset.edit)
      assert.notDeepEqual(preset.read, preset.edit)
    }
    assert.isFalse(S.is(AgentConfig)("unknown"))
  })

  it.effect("preserves shared options and explicit empty edit arguments", () =>
    Effect.gen(function* () {
      const custom = yield* S.decodeEffect(AgentConfig)({
        command: "wrapper",
        args: ["run"],
        read: ["--inspect"],
        edit: [],
        timeout: "1 minute"
      })
      assert.deepEqual(custom, {
        command: "wrapper",
        args: ["run"],
        read: ["--inspect"],
        edit: [],
        timeout: Duration.minutes(1)
      })
    })
  )

  it.effect("defaults shared and read arguments to empty arrays and leaves edit absent", () =>
    Effect.gen(function* () {
      const custom = yield* S.decodeEffect(AgentConfig)({ command: "wrapper" })
      assert.deepEqual(custom, { command: "wrapper", args: [], read: [] })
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
