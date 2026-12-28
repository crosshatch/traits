import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { ConfigProvider, Console, Effect, FileSystem, Layer, MutableRef, Path, pipe, Schema as S } from "effect"
import { Command } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"
import { HttpClient, HttpClientResponse } from "effect/http"
import { UserDirectories } from "effect/persistence"

import { AgentError, AgentErrorReason } from "../Agent/index.ts"
import { status } from "../Cli/commands/telemetry/status.ts"
import { Dismissal } from "../Review/index.ts"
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
type Requirements = Layer.Success<typeof services>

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
        during: Effect.Effect<void, never, Requirements | TraitsEnv.TraitsEnv> = Effect.void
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
              "traits.agent.permission": "edit",
              "traits.agent.spawned": false,
              "traits.agent.timeout_ms": 120000,
              "traits.agent.command": "private executable",
              "traits.agent.prompt": "private prompt",
              "traits.stop_reason": "pass_limit",
              "decisions.cost": 0.25,
              "traits.fix.pass": 2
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
      })
      yield* use({}, failures)
      const settings = yield* Telemetry.TelemetrySettings.load.pipe(environment)
      assert.isTrue(settings.enabled)
      assert.lengthOf(bodies, 1)
      assert.include(bodies[0], settings.id)
      assert.include(bodies[0], `"name":"Use"`)
      assert.include(bodies[0], "exception.type")
      assert.include(bodies[0], "RejectedError")
      assert.include(bodies[0], "DismissalExtractionError")
      assert.include(bodies[0], "AgentError")
      assert.notInclude(bodies[0], "traits.error.reason")
      assert.notInclude(bodies[0], "exception.message")
      assert.notInclude(bodies[0], "exception.stacktrace")
      assert.include(bodies[0], "pass_limit")
      assert.include(bodies[0], "traits.fix.pass")
      assert.include(bodies[0], "traits.agent.permission")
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

      yield* fs.writeFileString(file, `{"id":"${settings.id}","enabled":false,"later":1}`)
      yield* use({})
      assert.lengthOf(bodies, 2)
      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: false })).pipe(environment)
      const kept = yield* fs.readFileString(file)
      assert.include(kept, `"later": 1`)
    })
  )
})
