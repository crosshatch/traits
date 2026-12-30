import { assert, describe, it } from "@effect/vitest"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import * as TraitsConfig from "../TraitsConfig/index.ts"

describe("agent configuration", () => {
  it("resolves every preset to a command without output format flags", () => {
    for (const name of TraitsConfig.AgentPresetName.literals) {
      assert.isTrue(pipe(name, S.is(TraitsConfig.AgentConfig)))
      const { args } = TraitsConfig.resolveAgent(name)
      for (const flag of ["--format", "--output-format", "--json", "--verbose"]) {
        assert.notInclude(args, flag)
      }
    }
    for (const removed of ["unknown", "grok", "copilot"]) {
      assert.isFalse(pipe(removed, S.is(TraitsConfig.AgentConfig)))
    }
  })

  it.effect("decodes a custom command, defaults its arguments and rejects permission arguments", () =>
    Effect.gen(function* () {
      const custom = yield* pipe(
        { command: "wrapper", args: ["run"], timeout: "1 minute" },
        S.decodeEffect(TraitsConfig.AgentConfig)
      )
      assert.deepEqual(custom, { command: "wrapper", args: ["run"], timeout: Duration.minutes(1) })
      const bare = yield* pipe({ command: "wrapper" }, S.decodeEffect(TraitsConfig.AgentConfig))
      assert.deepEqual(bare, { command: "wrapper", args: [] })
      const decode = S.decodeUnknownExit(TraitsConfig.AgentConfig, { onExcessProperty: "error" })
      for (const invalid of [
        { command: "wrapper", read: [] },
        { command: "wrapper", edit: [] }
      ]) {
        assert.isTrue(Exit.isFailure(decode(invalid)))
      }
    })
  )

  it.effect("puts a preset's extra arguments ahead of the ones it has to end with", () =>
    Effect.gen(function* () {
      const agent = yield* pipe(
        { preset: "codex", args: ["--model", "example"], timeout: "1 minute" },
        S.decodeEffect(TraitsConfig.AgentConfig)
      )
      assert.deepEqual(TraitsConfig.resolveAgent(agent), {
        command: "codex",
        args: ["exec", "--model", "example", "--sandbox", "read-only", "-"],
        timeout: Duration.minutes(1)
      })
      const plain = yield* pipe({ preset: "codex" }, S.decodeEffect(TraitsConfig.AgentConfig))
      assert.deepEqual(TraitsConfig.resolveAgent(plain), TraitsConfig.resolveAgent("codex"))
      const decode = S.decodeUnknownExit(TraitsConfig.AgentConfig, { onExcessProperty: "error" })
      assert.isTrue(Exit.isFailure(decode({ preset: "codex", command: "codex" })))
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
