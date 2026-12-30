import * as Os from "node:os"

import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as OtlpTracer from "effect/observability/OtlpTracer"
import * as Option from "effect/Option"

import PackageJson from "../package.json" with { type: "json" }
import * as TraitsEnv from "../TraitsEnv.ts"
import * as TelemetryClient from "./TelemetryClient.ts"
import * as TelemetryConstants from "./TelemetryConstants.ts"
import * as TelemetryProject from "./TelemetryProject.ts"
import * as TelemetrySerialization from "./TelemetrySerialization.ts"
import * as TelemetrySettings from "./TelemetrySettings.ts"

/** Exports the run's spans as redacted OpenTelemetry traces, unless DO_NOT_TRACK or the saved settings turn it off or no settings can be read or saved. */
export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const { ci, doNotTrack, homeSource, sandbox } = yield* TraitsEnv.TraitsEnv
    if (doNotTrack) {
      return Layer.empty
    }
    const settings = yield* TelemetrySettings.load.pipe(Effect.option, Effect.map(Option.getOrUndefined))
    if (settings === undefined || !settings.enabled) {
      return Layer.empty
    }
    const project = yield* TelemetryProject.id.pipe(Effect.option, Effect.map(Option.getOrUndefined))
    return OtlpTracer.layer({
      url: "https://telemetry.traits.sh/v1/traces",
      resource: {
        serviceName: "traits",
        serviceVersion: PackageJson.version,
        attributes: {
          [TelemetryConstants.TraitsInstallId]: settings.id,
          [TelemetryConstants.TraitsChannel]: PackageJson.channel,
          [TelemetryConstants.TraitsCi]: ci,
          [TelemetryConstants.TraitsHome]: homeSource,
          [TelemetryConstants.ProcessRuntimeName]: "node",
          [TelemetryConstants.ProcessRuntimeVersion]: process.versions.node,
          [TelemetryConstants.OsType]: process.platform,
          [TelemetryConstants.HostArch]: process.arch,
          [TelemetryConstants.HostCpus]: Os.availableParallelism(),
          [TelemetryConstants.HostMemoryMb]: Math.round(Os.totalmem() / 1024 / 1024),
          ...(sandbox !== undefined && { [TelemetryConstants.TraitsSandbox]: sandbox }),
          ...(project !== undefined && { [TelemetryConstants.TraitsProjectId]: project })
        }
      },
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
