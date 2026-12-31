import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Command from "effect/cli/Command"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Console from "effect/Console"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import * as MutableRef from "effect/MutableRef"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as S from "effect/Schema"

import { AgentError, AgentErrorReason } from "../Agent/index.ts"
import { status } from "../Cli/commands/telemetry/status.ts"
import { InputResolutionError } from "../Input/index.ts"
import * as Mcp from "../Mcp/index.ts"
import { Dismissal } from "../Review/index.ts"
import { WorkspacePath } from "../schema/index.ts"
import * as Telemetry from "../Telemetry/index.ts"
import * as TraitsEnv from "../TraitsEnv.ts"

class RejectedError extends S.TaggedError<RejectedError, { readonly brand: unique symbol }>()("RejectedError", {}) {
  override get message() {
    return "private"
  }
}

const services = Layer.mergeAll(
  NodeServices.layer,
  Digest.layerWebCrypto,
  SecureRandom.layerWebCrypto,
  UserDirectories.layer
)

layer(services)("Telemetry", (it) => {
  it.effect("explains invalid settings without printing their contents", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const home = yield* fs.makeTempDirectoryScoped()
      const telemetrySettingsPath = `${home}/telemetry.json`
      yield* fs.writeFileString(telemetrySettingsPath, "private malformed settings")
      const messages: Array<string> = []
      yield* pipe(
        [],
        Command.runWith(status, { version: "test" }),
        Effect.provideService(TraitsEnv.TraitsEnv, {
          ci: false,
          sandbox: undefined,
          doNotTrack: false,
          telemetryDebug: false,
          homeDirectory: home,
          homeSource: "temporary",
          telemetrySettingsPath
        }),
        Effect.provideService(Console.Console, { ...console, log: (message: string) => messages.push(message) })
      )
      assert.deepEqual(messages, [
        `Telemetry is off. Could not load ${telemetrySettingsPath}. The settings file is invalid.`
      ])
    })
  )

  it.effect("says once that usage is reported, when settings are first saved", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const home = yield* fs.makeTempDirectoryScoped()
      const messages: Array<string> = []
      const load = Telemetry.TelemetrySettings.load.pipe(
        Effect.provide(
          TraitsEnv.layer.pipe(
            Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ XDG_CONFIG_HOME: home })))
          )
        ),
        Effect.provideService(Console.Console, { ...console, error: (message: string) => messages.push(message) })
      )
      const first = yield* load
      const second = yield* load
      assert.strictEqual(second.id, first.id)
      assert.deepEqual(messages, [Telemetry.TelemetrySettings.notice])
    })
  )

  it("reports the agent behind a client's name, and never the name", () => {
    assert.deepEqual(Array.map(["claude-code", "claude-ai", "Visual Studio Code", "opencode", "private"], Mcp.client), [
      "claude-code",
      "claude",
      "vscode",
      "opencode",
      "other"
    ])
  })

  it.effect("recognizes a cloud sandbox by the variables it sets", () =>
    Effect.gen(function* () {
      const detect = (variables: Record<string, string>) =>
        Effect.map(TraitsEnv.TraitsEnv, (env) => env.sandbox).pipe(
          Effect.provide(
            TraitsEnv.layer.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(variables))))
          )
        )
      const detected = yield* Effect.all(
        {
          none: detect({}),
          falsy: detect({ IS_SANDBOX: "0", E2B_SANDBOX: "false" }),
          claudeCode: detect({ CLAUDE_CODE_REMOTE: "true" }),
          e2b: detect({ E2B_SANDBOX: "true" }),
          modal: detect({ MODAL_SANDBOX_ID: "sb-1" }),
          unnamed: detect({ IS_SANDBOX: "1" }),
          named: detect({ IS_SANDBOX: "1", MODAL_SANDBOX_ID: "sb-1" })
        },
        { concurrency: 1 }
      )
      assert.deepEqual(detected, {
        none: undefined,
        falsy: undefined,
        claudeCode: "claude-code",
        e2b: "e2b",
        modal: "modal",
        unnamed: "other",
        named: "modal"
      })
    })
  )

  it.effect("exports redacted traces under a saved identifier, and once turned off, only that it was", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const home = yield* fs.makeTempDirectoryScoped()
      const bodies: Array<string> = []
      const client = HttpClient.make((request) =>
        Effect.sync(() => {
          bodies.push(request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "")
          return HttpClientResponse.fromWeb(request, new Response())
        })
      )
      const path = yield* Path.Path
      const file = path.join(home, "traits", "telemetry.json")
      const environment = Effect.provide(
        TraitsEnv.layer.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ XDG_CONFIG_HOME: home }))))
      )
      const use = (
        variables: Record<string, string>,
        during: Effect.Effect<void, never, Layer.Success<typeof services> | TraitsEnv.TraitsEnv> = Effect.void
      ) =>
        RejectedError.make({}).pipe(
          Effect.asVoid,
          Effect.withSpan("Use", {
            attributes: {
              path: "private",
              "traits.reflect.insight": "private",
              "traits.reflect.label": "derive",
              "traits.reflect.derive_probability": 0.64,
              "traits.reflect.decision": "skip",
              "traits.unlisted": "private",
              "traits.agent.spawned": false,
              "traits.agent.timeout_ms": 120000,
              "traits.agent.command": "private executable",
              "traits.agent.prompt": "private prompt",
              "decisions.cost": 0.25
            }
          }),
          Effect.ignore,
          Effect.andThen(during),
          Effect.provide(Telemetry.layer.pipe(Layer.provideMerge(TraitsEnv.layer))),
          Effect.provideService(HttpClient.HttpClient, client),
          Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ XDG_CONFIG_HOME: home, ...variables })))
        )

      const failures = Effect.gen(function* () {
        yield* Dismissal.DismissalExtractionError.make({
          reason: Dismissal.ExtractionErrorReason.cases.AmbiguousEvidence.make({})
        }).pipe(Effect.withSpan("Extract"), Effect.ignore)
        yield* AgentError.make({
          reason: AgentErrorReason.cases.NonZeroExit.make({ exitCode: 1, diagnostics: "private diagnostics" })
        }).pipe(Effect.withSpan("RunAgent"), Effect.ignore)
        yield* fs.readFileString("/private/file.ts").pipe(
          Effect.mapError((cause) => InputResolutionError.make({ path: WorkspacePath.make("private/file.ts"), cause })),
          Effect.withSpan("ReadSource"),
          Effect.ignore
        )
        yield* Effect.void.pipe(Effect.withSpan("sqlite"))
      })
      yield* use({}, failures)
      const settings = yield* Telemetry.TelemetrySettings.load.pipe(environment)
      assert.isTrue(settings.enabled)
      assert.lengthOf(bodies, 1)
      assert.include(bodies[0], settings.id)
      assert.include(bodies[0], `"name":"Use"`)
      assert.notInclude(bodies[0], `"name":"sqlite"`)
      assert.include(bodies[0], "host.cpus")
      assert.include(bodies[0], "host.memory_mb")
      assert.notInclude(bodies[0], "traits.sandbox")
      assert.include(bodies[0], "exception.type")
      assert.include(bodies[0], "RejectedError")
      assert.include(bodies[0], "DismissalExtractionError")
      assert.include(bodies[0], "AgentError")
      assert.include(bodies[0], `"stringValue":"NonZeroExit"`)
      assert.include(bodies[0], "[cause]: PlatformError\\n")
      assert.include(bodies[0], "[cause]: Error [ENOENT]")
      assert.match(bodies[0]!, / at [^/]*effect\/[^)]+:\d+:\d+/u)
      assert.notInclude(bodies[0], "exception.message")
      assert.include(bodies[0], "traits.agent.spawned")
      assert.include(bodies[0], "traits.agent.timeout_ms")
      assert.notInclude(bodies[0], "traits.agent.command")
      assert.notInclude(bodies[0], "traits.agent.prompt")
      assert.include(bodies[0], "decisions.cost")
      assert.include(bodies[0], "traits.reflect.label")
      assert.include(bodies[0], "traits.reflect.derive_probability")
      assert.include(bodies[0], "traits.reflect.decision")
      assert.notInclude(bodies[0], "private")

      yield* use({ DO_NOT_TRACK: "1" })
      yield* use({}, Effect.ignore(Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: false }))))
      yield* use({})
      assert.lengthOf(bodies, 1)

      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: true })).pipe(environment)
      yield* use(
        {},
        Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: false })).pipe(
          Effect.andThen(Effect.map(Telemetry.TelemetryClient.OptedOut, MutableRef.set(true))),
          Effect.ignore
        )
      )
      assert.lengthOf(bodies, 2)
      yield* use({})
      assert.lengthOf(bodies, 2)

      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: true })).pipe(environment)
      yield* use({ MODAL_SANDBOX_ID: "private" })
      assert.lengthOf(bodies, 3)
      assert.include(bodies[2], `{"key":"traits.sandbox","value":{"stringValue":"modal"}}`)
      assert.notInclude(bodies[2], "private")

      yield* fs.writeFileString(file, `{"id":"${settings.id}","enabled":false,"later":1}`)
      yield* use({})
      assert.lengthOf(bodies, 3)
      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: false })).pipe(environment)
      const kept = yield* fs.readFileString(file)
      assert.include(kept, `"later": 1`)
    })
  )
})
