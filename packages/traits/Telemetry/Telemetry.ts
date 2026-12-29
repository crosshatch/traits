import * as Os from "node:os"

import { ConfigProvider, Effect, Layer, Logger, Option } from "effect"
import { OtlpTracer } from "effect/observability"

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
    const { ci, doNotTrack, homeSource } = yield* TraitsEnv.TraitsEnv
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
          // oxlint-disable-next-line effecttsgo/process-env-in-effect -- The build replaces this expression with the channel it was given.
          [TelemetryConstants.TraitsChannel]: process.env.TRAITS_CHANNEL ?? "dev",
          [TelemetryConstants.TraitsCi]: ci,
          [TelemetryConstants.TraitsHome]: homeSource,
          [TelemetryConstants.ProcessRuntimeName]: "node",
          [TelemetryConstants.ProcessRuntimeVersion]: process.versions.node,
          [TelemetryConstants.OsType]: process.platform,
          [TelemetryConstants.HostArch]: process.arch,
          [TelemetryConstants.HostCpus]: Os.availableParallelism(),
          [TelemetryConstants.HostMemoryMb]: Math.round(Os.totalmem() / 1024 / 1024),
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
