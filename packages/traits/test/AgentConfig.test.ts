import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Schema as S } from "effect"

import * as TraitsConfig from "../TraitsConfig/index.ts"

describe("agent configuration", () => {
  it("defines read and edit arguments for every preset", () => {
    for (const name of TraitsConfig.AgentPreset.literals) {
      const preset = TraitsConfig.agentPresets[name]
      assert.isNotEmpty(preset.displayName)
      assert.isTrue(S.is(TraitsConfig.AgentConfig)(preset))
      assert.isArray(preset.edit)
      assert.notDeepEqual<ReadonlyArray<string>>(preset.read, preset.edit)
      for (const flag of ["--format", "--output-format", "--json", "--verbose"]) {
        assert.notInclude(preset.args, flag)
        assert.notInclude(preset.read, flag)
        assert.notInclude(preset.edit, flag)
      }
    }
    assert.isFalse(S.is(TraitsConfig.AgentConfig)("unknown"))
  })

  it.effect("preserves shared options and explicit empty edit arguments", () =>
    Effect.gen(function* () {
      const custom = yield* S.decodeEffect(TraitsConfig.AgentConfig)({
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
      const custom = yield* S.decodeEffect(TraitsConfig.AgentConfig)({ command: "wrapper" })
      assert.deepEqual(custom, { command: "wrapper", args: [], read: [] })
    })
  )

  it.effect("accepts a preset in the project configuration", () =>
    Effect.gen(function* () {
      const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({
        models: { decision: "openai/example" },
        agent: "claude"
      })
      assert.strictEqual(config.agent, "claude")
    })
  )
})
