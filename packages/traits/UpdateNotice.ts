import * as Clock from "effect/Clock"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as S from "effect/Schema"
import * as SemVer from "effect/SemVer"

import PackageJson from "./package.json" with { type: "json" }
import * as AtomicFile from "./util/AtomicFile.ts"

export class UpdateNotice extends Context.Service<UpdateNotice, Option.Option<string>>()("traits/UpdateNotice") {}

const latest = HttpClient.get(`https://registry.npmjs.org/${PackageJson.name}/latest`).pipe(
  Effect.flatMap(HttpClientResponse.filterStatusOk),
  Effect.flatMap(HttpClientResponse.schemaBodyJson(S.Struct({ version: S.SemVerFromString }))),
  Effect.map((manifest) => manifest.version),
  Effect.timeout("3 seconds")
)

const notice = Effect.fn("UpdateNotice.notice")(function* (version: SemVer.SemVer) {
  const current = yield* Effect.fromResult(SemVer.parse(PackageJson.version))
  return SemVer.isGreaterThan(version, current)
    ? Option.some(`Traits update available (${SemVer.format(current)} → ${SemVer.format(version)}).`)
    : Option.none<string>()
})

export const layer = Layer.effect(
  UpdateNotice,
  latest.pipe(
    Effect.flatMap(notice),
    Effect.orElseSucceed(() => Option.none<string>())
  )
)

const entry = S.fromJsonString(S.Struct({ checked: S.Int, version: S.SemVerFromString }))

/** Display the last successful lookup immediately. Refresh for the next invocation only while this command is running. */
export const cachedAt = Effect.fn("UpdateNotice.cachedAt")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = path.join(directory, "latest.json")
  const cached = yield* fs
    .readFileString(file)
    .pipe(Effect.flatMap(S.decodeEffect(entry)), Effect.option, Effect.map(Option.getOrUndefined))
  const now = yield* Clock.currentTimeMillis
  if (cached === undefined || cached.checked > now || now - cached.checked >= 86_400_000) {
    yield* Effect.gen(function* () {
      const version = yield* latest
      const content = yield* pipe({ checked: now, version }, S.encodeEffect(entry))
      yield* fs.makeDirectory(directory, { recursive: true })
      yield* AtomicFile.write(content, file)
    }).pipe(Effect.ignore, Effect.forkScoped)
  }
  return cached === undefined ? Option.none<string>() : yield* notice(cached.version)
})

export const layerCached = Layer.effect(
  UpdateNotice,
  UserDirectories.UserDirectories.use((dirs) => dirs.cache("traits")).pipe(
    Effect.flatMap(cachedAt),
    Effect.orElseSucceed(() => Option.none<string>())
  )
)
