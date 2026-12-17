import { Console, Context, Effect, FileSystem, Layer, MutableRef } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

import * as TraitsEnv from "../TraitsEnv.ts"
import * as TelemetrySettings from "./TelemetrySettings.ts"

/** Whether this process turned telemetry off, which it may still report, as the last thing it reports. */
export const OptedOut = Context.Reference("traits/Telemetry/TelemetryClient/OptedOut", {
  defaultValue: () => MutableRef.make(false)
})

/**
 * The client the exporter posts with. It sends only while the saved settings still say telemetry is on, so that
 * turning it off reaches a process that is already running, such as an MCP server. It saves nothing itself. The process that turned it off still sends, to report that
 * it did. In debug, it prints what it would send and sends nothing.
 */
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
    const context = yield* Effect.context<Effect.Services<typeof TelemetrySettings.read>>().pipe(
      Effect.map(Context.pick(TraitsEnv.TraitsEnv, FileSystem.FileSystem))
    )
    return HttpClient.make((request) =>
      TelemetrySettings.read.pipe(
        Effect.provide(context),
        Effect.map(({ enabled }) => enabled),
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
