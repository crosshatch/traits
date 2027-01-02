import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"

import { DatabaseProvider } from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

layer(
  Layer.mergeAll(
    NodeServices.layer,
    TestUserDirectories.layer,
    NodeHttpClient.layerUndici,
    Digest.layerWebCrypto,
    SecureRandom.layerWebCrypto,
    Layer.succeed(DatabaseProvider, LocalDatabase.layerFromGitRoot)
  )
)("Preflight", (it) => {
  it.effect("checks the configuration and credentials before providing the model", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({})
      const config = path.join(root, "traits.json")
      const setup = Layer.succeed(GitRoot, { root, main: undefined })
      const run = Layer.build(Preflight.layer).pipe(Effect.scoped, Effect.provide(setup))
      const environment = (variables: Record<string, string>) =>
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(variables)))
      const failure = run.pipe(
        Effect.catchTags({ PlatformError: Effect.die, ProcessError: Effect.die, SchemaError: Effect.die }),
        Effect.flip,
        environment({})
      )

      const missing = yield* failure
      assert.strictEqual(missing.issues[0]._tag, "ConfigMissing")
      assert.include(missing.message, "traits/SETUP.md")
      assert.include(missing.message, "traits/traits.schema.json")

      yield* fs.writeFileString(config, `{"models":{"decision":"unknown/model"}}`)
      const invalid = yield* failure
      assert.strictEqual(invalid.issues[0]._tag, "ConfigInvalid")
      assert.include(invalid.message, config)
      assert.include(invalid.message, `["models"]["decision"]`)

      yield* fs.writeFileString(config, `{"$schema":"./traits.schema.json","models":{"decision":"openai/gpt"}}`)
      const unauthenticated = yield* failure
      assert.strictEqual(unauthenticated.issues[0]._tag, "CredentialsMissing")
      assert.include(unauthenticated.message, "OPENAI_API_KEY")

      const lock = path.join(root, "traits-lock.json")
      yield* fs.writeFileString(lock, `{"traits":{"a":"maybe"}}`)
      const unlocked = yield* failure
      assert.strictEqual(unlocked.issues[0]._tag, "LockInvalid")
      assert.include(unlocked.message, lock)
      yield* fs.remove(lock)

      const checked = yield* Effect.service(TraitsConfig.CurrentTraitsConfig).pipe(
        Effect.provide(Preflight.layer.pipe(Layer.provide(setup))),
        environment({ OPENAI_API_KEY: "key" })
      )
      assert.deepEqual(checked.models.decision, { provider: "openai", model: "gpt" })
    })
  )

  it.effect("collects independent issues and rechecks repairs without running an agent", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({
        "traits.json": '{"models":{"decision":"openai/gpt"},"agent":{"command":"./agent"}}',
        "traits/a.trait": "invalid",
        "traits/b.trait": "invalid"
      })
      const tags = (issues: ReadonlyArray<Preflight.PreflightIssue>) => Array.map(issues, (issue) => issue._tag)
      const check = Preflight.check.pipe(
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provideService(Preflight.Needs, ["Reviewing suspicions"])
      )
      const failed = yield* check.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({}))))
      assert.deepEqual(tags(failed.issues), [
        "CredentialsMissing",
        "TraitInvalid",
        "TraitInvalid",
        "AgentNotExecutable"
      ])
      assert.deepEqual(tags(failed.warnings), ["DatabaseNotIgnored"])
      const message = Array.join(Array.map(failed.issues, Preflight.describe), " ")
      for (const text of ["OPENAI_API_KEY", "traits/a.trait", "traits/b.trait", "Reviewing suspicions"]) {
        assert.include(message, text)
      }
      yield* fs.remove(path.join(root, "traits/a.trait"))
      yield* fs.remove(path.join(root, "traits/b.trait"))
      yield* TempRepo.write({ root, file: ".gitignore", content: "/traits.sqlite\n/traits.sqlite-*\n" })
      yield* TempRepo.write({ root, file: "agent", content: "#!/bin/sh\ntouch invoked\n" })
      yield* fs.chmod(path.join(root, "agent"), 0o755)
      const repaired = yield* check.pipe(
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })))
      )
      assert.deepEqual(repaired, { issues: [], warnings: [] })
      const invoked = yield* fs.exists(path.join(root, "invoked"))
      assert.isFalse(invoked)
    })
  )

  it.effect("reports traits in the format of an earlier release together, apart from invalid ones", () =>
    Effect.gen(function* () {
      const trait = (fields: string) => `---\nname: a\nsubject: Code.\npurpose: Clarity.\n${fields}\n---\n`
      const root = yield* TempRepo.make({
        "traits.json": '{"models":{"decision":"openai/gpt"}}',
        ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n",
        "traits/a.trait": trait("requirement: Be clear.\napplicability: All code."),
        "traits/b.trait": trait("assertion: Be clear.\napplicability: All code."),
        "traits/c.trait": trait("assertion: Be clear.\nunknown: field"),
        "traits/d.trait": trait("assertion: Be clear.")
      })
      const { issues } = yield* Preflight.check.pipe(
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })))
      )
      assert.deepEqual(
        Array.map(issues, (issue) => issue._tag),
        ["TraitsOutdated", "TraitInvalid"]
      )
      assert.deepEqual(
        issues[0],
        Preflight.PreflightIssue.cases.TraitsOutdated.make({ paths: ["traits/a.trait", "traits/b.trait"] })
      )
      assert.include(Preflight.describe(issues[0]!), "traits/SETUP.md")
      assert.include(Preflight.describe(issues[1]!), "traits/c.trait")
    })
  )

  it.effect("warns about an agent that cannot run only while nothing needs it", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        "traits.json": '{"models":{"decision":"openai/gpt"},"agent":{"command":"./agent"}}',
        ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n"
      })
      const { issues, warnings } = yield* Preflight.check.pipe(
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })))
      )
      assert.isEmpty(issues)
      assert.deepEqual(warnings, [Preflight.PreflightIssue.cases.AgentNotExecutable.make({ command: "./agent" })])
    })
  )

  it.effect("warns about disable patterns that cover no trait file", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        "traits.json": '{"models":{"decision":"openai/gpt"},"disable":["traits/off.trait","traits/missing.trait"]}',
        ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n",
        "traits/off.trait": "Not a trait."
      })
      const { issues, warnings } = yield* Preflight.check.pipe(
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })))
      )
      assert.isEmpty(issues)
      assert.deepEqual(warnings, [
        Preflight.PreflightIssue.cases.DisableUnmatched.make({ patterns: ["traits/missing.trait"] })
      ])
    })
  )

  it.effect("reports storage that cannot be opened alongside missing configuration", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits.sqlite": "broken" })
      const { issues } = yield* Preflight.check.pipe(Effect.provideService(GitRoot, { root, main: undefined }))
      assert.deepEqual(
        Array.map(issues, (issue) => issue._tag),
        ["DatabaseUnusable", "ConfigMissing"]
      )
    })
  )
})
