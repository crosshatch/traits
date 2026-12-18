import { Effect, Option, Schema as S, SemVer } from "effect"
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
  Effect.catch(() => Effect.succeed(Option.none<SemVer.SemVer>())),
  Effect.withSpan("TraitsVersion.updateAvailable")
)

/** What to tell an agent when npm has a later release than the one running, which keeps working meanwhile. */
export const updateNotice = updateAvailable.pipe(
  Effect.map(
    Option.map((latest) => {
      const running = SemVer.format(current)
      const released = SemVer.format(latest)
      return `Traits ${running} is running, and ${released} has been released. Update the traits package to ${released} with the project's package manager. If Traits runs as an MCP server, then ask the user to restart it afterwards, since the running server stays on ${running} until they do.`
    })
  ),
  Effect.withSpan("TraitsVersion.updateNotice")
)
