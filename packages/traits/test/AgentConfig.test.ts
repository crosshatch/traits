import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Schema as S } from "effect"

import { AgentConfig, resolve } from "../TraitsConfig/AgentConfig.ts"
import { TraitsConfig } from "../TraitsConfig/TraitsConfig.ts"

describe("agent configuration", () => {
  it.effect("selects permissions independently for each preset", () =>
    Effect.gen(function* () {
      const plan = yield* resolve("opencode", "read")
      const build = yield* resolve("opencode", "edit")
      assert.deepEqual(plan.args, ["run", "--agent", "plan"])
      assert.deepEqual(build.args, ["run", "--agent", "build"])
      const inspect = yield* resolve("claude", "read")
      const fix = yield* resolve("claude", "edit")
      assert.include(inspect.args, "Read,Glob,Grep")
      assert.include(fix.args, "acceptEdits")
      const read = yield* resolve("codex", "read")
      const edit = yield* resolve("codex", "edit")
      assert.deepEqual(read.args, ["exec", "--sandbox", "read-only", "-"])
      assert.deepEqual(edit.args, ["exec", "--sandbox", "workspace-write", "-"])
      assert.isFalse(S.is(AgentConfig)("unknown"))
    })
  )

  it.effect("appends permission arguments and preserves shared options", () =>
    Effect.gen(function* () {
      const custom = yield* S.decodeEffect(AgentConfig)({
        command: "wrapper",
        args: ["run"],
        read: ["--inspect"],
        edit: [],
        timeout: "1 minute"
      })
      const read = yield* resolve(custom, "read")
      const edit = yield* resolve(custom, "edit")
      assert.deepEqual(read, { command: "wrapper", args: ["run", "--inspect"], timeout: Duration.minutes(1) })
      assert.deepEqual(edit.args, ["run"])
    })
  )

  it.effect("uses shared arguments for reads and disables edits when both are omitted", () =>
    Effect.gen(function* () {
      const custom = yield* S.decodeEffect(AgentConfig)({ command: "wrapper", args: ["run"] })
      const read = yield* resolve(custom, "read")
      assert.deepEqual(read, { command: "wrapper", args: ["run"] })
      const error = yield* Effect.flip(resolve(custom, "edit"))
      assert.strictEqual(error._tag, "AgentEditUnsupported")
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
