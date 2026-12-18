import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Effect, FileSystem, Schema as S } from "effect"

import * as Agent from "../Agent/Agent.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

const prompt = "Find 'callers'.\n$(echo literal)"
const run = Effect.fnUntraced(
  function* (agent: unknown) {
    const fs = yield* FileSystem.FileSystem
    const root = yield* fs.makeTempDirectoryScoped()
    yield* fs.writeFileString(`${root}/marker`, "root")
    const config = yield* S.decodeUnknownEffect(TraitsConfig.TraitsConfig)({
      models: { decision: "openai/example" },
      ...(agent === undefined ? {} : { agent })
    })
    return yield* Agent.Agent.use((service) => service.run({ permission: "read", prompt })).pipe(
      Effect.provide(Agent.layer),
      Effect.provideService(GitRoot, { root, main: root }),
      Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
      Effect.result
    )
  },
  Effect.scoped,
  Effect.provide(NodeServices.layer)
)

describe("agent process", () => {
  it.effect("reads stdin in the project root and keeps diagnostics out of the reply", () =>
    Effect.gen(function* () {
      const result = yield* run({
        command: process.execPath,
        args: [
          "-e",
          "const fs = require('node:fs'); console.error('log'); console.log(fs.readFileSync('marker', 'utf8'), process.argv[1], fs.readFileSync(0, 'utf8'))"
        ],
        read: ["read"],
        edit: ["edit"]
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") assert.strictEqual(result.success, `root read ${prompt}`)
    })
  )

  it.effect("substitutes only a standalone prompt argument and closes stdin", () =>
    Effect.gen(function* () {
      const result = yield* run({
        command: process.execPath,
        args: [
          "-e",
          "console.log(process.argv[1], process.argv[2] + require('node:fs').readFileSync(0, 'utf8'))",
          "prefix{prompt}"
        ],
        read: ["{prompt}"]
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") assert.strictEqual(result.success, `prefix{prompt} ${prompt}`)
    })
  )

  it.live("fails on missing configuration, spawn errors, nonzero exits, empty replies and timeouts", () =>
    Effect.gen(function* () {
      for (const [config, expected] of [
        [undefined, "AgentError"],
        [{ command: "./missing" }, "PlatformError"],
        [{ command: process.execPath, args: ["-e", "console.log('partial'); process.exit(1)"] }, "AgentError"],
        [{ command: process.execPath, args: ["-e", "console.log('  ')"] }, "AgentError"],
        [
          { command: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"], timeout: "100 millis" },
          "TimeoutError"
        ]
      ] as const) {
        const result = yield* run(config)
        assert.strictEqual(result._tag, "Failure")
        if (result._tag === "Failure") assert.strictEqual(result.failure._tag, expected)
      }
    })
  )
})
