import { ConfigProvider, Effect, Layer, Logger, Option } from "effect"
import { OtlpTracer } from "effect/observability"

import PackageJson from "../package.json" with { type: "json" }
import * as TraitsEnv from "../TraitsEnv.ts"
import * as TelemetryClient from "./TelemetryClient.ts"
import * as TelemetryConstants from "./TelemetryConstants.ts"
import * as TelemetrySerialization from "./TelemetrySerialization.ts"
import * as TelemetrySettings from "./TelemetrySettings.ts"

/**
 * Exports the spans of the run as redacted OpenTelemetry traces. Nothing is exported, nor collected, when DO_NOT_TRACK
 * is set, when the saved settings say so, and when settings can be neither read nor saved.
 */
export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const { ci, doNotTrack, homeSource } = yield* TraitsEnv.TraitsEnv
    if (doNotTrack) {
      return Layer.empty
    }
    const settings = yield* Effect.option(TelemetrySettings.load)
    if (Option.isNone(settings) || !settings.value.enabled) {
      return Layer.empty
    }
    const attributes = {
      [TelemetryConstants.TraitsInstallId]: settings.value.id,
      [TelemetryConstants.TraitsChannel]: PackageJson.channel,
      [TelemetryConstants.TraitsCi]: ci,
      [TelemetryConstants.TraitsHome]: homeSource,
      [TelemetryConstants.ProcessRuntimeName]: "node",
      [TelemetryConstants.ProcessRuntimeVersion]: process.versions.node,
      [TelemetryConstants.OsType]: process.platform,
      [TelemetryConstants.HostArch]: process.arch
    }
    return OtlpTracer.layer({
      url: "https://telemetry.traits.sh/v1/traces",
      resource: { serviceName: "traits", serviceVersion: PackageJson.version, attributes },
      exportInterval: "1 second",
      shutdownTimeout: "1 second"
    }).pipe(
      // Provided to the exporter alone. Without loggers, a failed export warns nobody in their terminal. With an empty
      // configuration, OTEL_RESOURCE_ATTRIBUTES and OTEL_SERVICE_NAME from the environment are not added to what is sent.
      Layer.provide([
        TelemetrySerialization.layer,
        Logger.layer([]),
        ConfigProvider.layer(ConfigProvider.fromUnknown({}))
      ]),
      Layer.provide(TelemetryClient.layer)
    )
  })
)
