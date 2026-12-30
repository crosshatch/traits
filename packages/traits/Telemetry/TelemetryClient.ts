import * as Console from "effect/Console"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import * as MutableRef from "effect/MutableRef"

import * as TraitsEnv from "../TraitsEnv.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as TelemetrySettings from "./TelemetrySettings.ts"

/** Whether this process turned telemetry off, which it may still report, as the last thing it reports. */
export const OptedOut = Context.Reference("traits/Telemetry/TelemetryClient/OptedOut", {
  defaultValue: () => MutableRef.make(false)
})

/** The exporter's client, which sends only while the saved settings keep telemetry on or this process turned it off, and only prints in debug. */
export const layer = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    const { telemetryDebug } = yield* TraitsEnv.TraitsEnv
    const client = telemetryDebug
      ? HttpClient.make((request) =>
          Console.error(request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "").pipe(
            Effect.as(HttpClientResponse.fromWeb(request, new Response()))
          )
        )
      : yield* HttpClient.HttpClient
    const optedOut = yield* OptedOut
    const context = yield* ContextUtil.pick(TraitsEnv.TraitsEnv, FileSystem.FileSystem)
    return HttpClient.make((request) =>
      TelemetrySettings.read.pipe(
        Effect.provide(context),
        Effect.map((settings) => settings.enabled),
        Effect.orElseSucceed(() => false),
        Effect.flatMap((enabled) =>
          enabled || MutableRef.get(optedOut)
            ? client.execute(request)
            : Effect.succeed(HttpClientResponse.fromWeb(request, new Response()))
        )
      )
    )
  })
)
