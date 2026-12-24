import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Exit, pipe, Schema as S } from "effect"

import * as TraitsConfig from "../TraitsConfig/index.ts"

describe("agent configuration", () => {
  it("defines read and edit arguments for every preset", () => {
    for (const name of TraitsConfig.AgentPresetName.literals) {
      const preset = TraitsConfig.agentPresets[name]
      assert.isTrue(pipe(preset, S.is(TraitsConfig.AgentConfig)))
      assert.isArray(preset.edit)
      assert.notDeepEqual<ReadonlyArray<string>>(preset.read, preset.edit)
      for (const flag of ["--format", "--output-format", "--json", "--verbose"]) {
        assert.notInclude(preset.args, flag)
        assert.notInclude(preset.read, flag)
        assert.notInclude(preset.edit, flag)
      }
    }
    assert.isFalse(pipe("unknown", S.is(TraitsConfig.AgentConfig)))
  })

  it.effect("preserves shared options and explicit empty edit arguments", () =>
    Effect.gen(function* () {
      const custom = yield* pipe(
        {
          command: "wrapper",
          args: ["run"],
          read: ["--inspect"],
          edit: [],
          timeout: "1 minute"
        },
        S.decodeEffect(TraitsConfig.AgentConfig)
      )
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
      const custom = yield* pipe({ command: "wrapper" }, S.decodeEffect(TraitsConfig.AgentConfig))
      assert.deepEqual(custom, { command: "wrapper", args: [], read: [] })
    })
  )

  it.effect("adds a preset's extra arguments after its shared ones and keeps its permission arguments", () =>
    Effect.gen(function* () {
      const agent = yield* pipe(
        { preset: "codex", args: ["--model", "example"], timeout: "1 minute" },
        S.decodeEffect(TraitsConfig.AgentConfig)
      )
      assert.deepEqual(TraitsConfig.resolveAgent(agent), {
        command: "codex",
        args: ["exec", "--model", "example"],
        read: ["--sandbox", "read-only", "-"],
        edit: ["--sandbox", "workspace-write", "-"],
        timeout: Duration.minutes(1)
      })
      const plain = yield* pipe({ preset: "codex" }, S.decodeEffect(TraitsConfig.AgentConfig))
      assert.deepEqual(TraitsConfig.resolveAgent(plain), TraitsConfig.resolveAgent("codex"))
      const decode = S.decodeUnknownExit(TraitsConfig.AgentConfig, { onExcessProperty: "error" })
      for (const invalid of [
        { preset: "codex", command: "codex" },
        { preset: "codex", read: [] }
      ]) {
        assert.isTrue(Exit.isFailure(decode(invalid)))
      }
    })
  )

  it.effect("accepts a preset in the project configuration", () =>
    Effect.gen(function* () {
      const config = yield* pipe(
        {
          models: { decision: "openai/example" },
          agent: "claude"
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      assert.strictEqual(config.agent, "claude")
    })
  )
})
