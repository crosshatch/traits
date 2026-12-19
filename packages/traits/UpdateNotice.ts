import { Context, Effect, Layer, Option, Schema as S, SemVer } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

import PackageJson from "./package.json" with { type: "json" }

/** The result of the single update check shared by the CLI and MCP instructions: a short notice when npm has a later release than the one running. None when it has not, or when npm does not answer in time. */
export class UpdateNotice extends Context.Service<UpdateNotice, Option.Option<string>>()("traits/UpdateNotice") {}

export const layer = Layer.effect(
  UpdateNotice,
  Effect.gen(function* () {
    const current = yield* Effect.fromResult(SemVer.parse(PackageJson.version))
    return yield* HttpClient.get(`https://registry.npmjs.org/${PackageJson.name}/latest`).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(S.Struct({ version: S.SemVerFromString }))),
      Effect.timeoutOption("3 seconds"),
      Effect.map(Option.filter(({ version }) => SemVer.isGreaterThan(version, current))),
      Effect.orElseSucceed(() => Option.none<{ readonly version: SemVer.SemVer }>()),
      Effect.map(
        Option.map(({ version }) => `Traits update available (${SemVer.format(current)} → ${SemVer.format(version)}).`)
      )
    )
  }).pipe(Effect.withSpan("UpdateNotice.layer"))
)
