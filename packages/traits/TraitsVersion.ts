import { Context, Effect, Layer, Option, Schema as S, SemVer } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

import PackageJson from "./package.json" with { type: "json" }

/** The version of Traits that is running. */
export const current = SemVer.parseUnsafe(PackageJson.version)

/** The latest version of Traits published to npm. */
export const latest = HttpClient.get(`https://registry.npmjs.org/${PackageJson.name}/latest`).pipe(
  Effect.flatMap(HttpClientResponse.filterStatusOk),
  Effect.flatMap(HttpClientResponse.schemaBodyJson(S.Struct({ version: S.SemVerFromString }))),
  Effect.map(({ version }) => version),
  Effect.withSpan("TraitsVersion.latest")
)

/** The version to update to, when npm has a later one than the one running. None when it has not, or when npm does not answer in time. */
export const updateAvailable = latest.pipe(
  Effect.timeoutOption("3 seconds"),
  Effect.map(Option.filter((version) => SemVer.isGreaterThan(version, current))),
  Effect.orElseSucceed(() => Option.none<SemVer.SemVer>()),
  Effect.withSpan("TraitsVersion.updateAvailable")
)

/** A short notice when a newer release is available. */
export const updateNotice = updateAvailable.pipe(
  Effect.map(Option.map((latest) => `Traits update available (${SemVer.format(current)} → ${SemVer.format(latest)}).`)),
  Effect.withSpan("TraitsVersion.updateNotice")
)

/** The result of the single update check shared by the CLI and MCP instructions. */
export class UpdateNotice extends Context.Service<UpdateNotice, Option.Option<string>>()(
  "traits/TraitsVersion/UpdateNotice"
) {
  static readonly layer = Layer.effect(UpdateNotice, updateNotice)
}
