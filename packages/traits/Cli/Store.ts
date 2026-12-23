import { homedir } from "node:os"

import { Console, Effect, FileSystem, Layer, Option, Path, pipe, Schema as S, String } from "effect"
import { FetchHttpClient, HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http"
import { ChildProcess } from "effect/process"

import { Sqlite, Batch } from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { Digest } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"

export const parseRemote = (remote: string) => {
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)(?<repository>[\w-]+\/[\w.-]+?)(?:\.git)?\/?$/iu.exec(
      String.trim(remote)
    )
  const repository = match?.groups?.repository
  return repository === undefined ? undefined : String.toLowerCase(repository)
}

const identity = Effect.fn("Store.identity")(function* (origin: string) {
  const { root } = yield* GitRoot
  const remote = yield* ProcessUtil.run(ChildProcess.make("git", ["-C", root, "remote", "get-url", "origin"]))
  const repository = parseRemote(remote.stdout)
  if (remote.exitCode !== 0 || repository === undefined)
    return yield* Sqlite.error("Expected a github.com origin remote for the shared store.")
  const path = yield* Path.Path
  const key = yield* pipe(`${origin}/${repository}`, Digest.fromJson(S.String))
  return { repository, file: path.join(homedir(), ".traits", "sessions", key) }
})

const Session = S.Struct({ session: S.NonEmptyString, credential: S.NonEmptyString })
const Reply = S.Union([Session, S.Struct({ pending: S.Literals(["authorization_pending", "slow_down"]) })])
const Device = S.Struct({
  device_code: S.NonEmptyString,
  user_code: S.String.check(S.isPattern(/^[A-Z0-9-]+$/u)),
  interval: S.Int.check(S.isGreaterThan(0)),
  expires_in: S.Int
})
const Metadata = S.Struct({ protocol: S.Literal(Batch.version), clientId: S.NonEmptyString })

const exchange = (
  origin: string,
  body:
    | { readonly repository: string; readonly credential: string }
    | { readonly repository: string; readonly deviceCode: string }
) =>
  HttpClientRequest.post(`${origin}/session`).pipe(
    HttpClientRequest.bodyJsonUnsafe(body),
    HttpClient.execute,
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(Reply)),
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
    Effect.timeout("25 seconds"),
    Effect.mapError(() =>
      Sqlite.error(
        "Store access denied or expired. Check the GitHub App installation and repository write access, then run traits login again."
      )
    )
  )

/** Require an explicit origin at login. A checkout can select only an already trusted origin and repository pair. */
export const login = Effect.fn("Store.login")(
  function* (origin: string) {
    const { store } = yield* TraitsConfig.load
    if (store?.url !== origin) return yield* Sqlite.error("The supplied store must match store.url in traits.json.")
    const { repository, file } = yield* identity(origin)
    const metadata = yield* HttpClient.get(`${origin}/version`).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Metadata)),
      Effect.timeout("15 seconds"),
      Effect.mapError(() =>
        Sqlite.error("The Worker must support SQLite batches and have a GitHub App client ID configured.")
      )
    )
    const device = yield* HttpClientRequest.post("https://github.com/login/device/code").pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.bodyJsonUnsafe({ client_id: metadata.clientId }),
      HttpClient.execute,
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Device)),
      Effect.timeout("15 seconds"),
      Effect.mapError(() => Sqlite.error("GitHub device login failed. Enable device flow on the GitHub App."))
    )
    yield* Console.log(
      `Authorize ${origin} for ${repository} at https://github.com/login/device with code ${device.user_code}`
    )
    let interval = device.interval
    for (let elapsed = 0; elapsed + interval < device.expires_in;) {
      yield* Effect.sleep(`${interval} seconds`)
      elapsed += interval
      const result = yield* exchange(origin, { repository, deviceCode: device.device_code })
      if ("pending" in result) {
        if (result.pending === "slow_down") interval += 5
        continue
      }
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      yield* fs.makeDirectory(path.dirname(file), { recursive: true, mode: 0o700 })
      const directory = yield* AtomicFile.staging(file)
      const staged = path.join(directory, "session")
      yield* fs.writeFileString(staged, result.credential, { mode: 0o600, flag: "wx" })
      yield* fs.rename(staged, file)
      return yield* Console.log(`Connected to the shared store for ${repository}.`)
    }
    return yield* Sqlite.error("Device code expired. Run traits login again.")
  },
  Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
  Effect.scoped
)

const local = (origin: string) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const fs = yield* FileSystem.FileSystem
      const refresh = Effect.gen(function* () {
        const { repository, file } = yield* identity(origin)
        const credential = yield* fs.readFileString(file)
        const result = yield* exchange(origin, { repository, credential })
        if (!("session" in result)) return yield* Sqlite.error("Invalid session")
        return result.session
      })
      const context = yield* Effect.context<Effect.Services<typeof refresh>>()
      const token = yield* Effect.cachedWithTTL(refresh.pipe(Effect.provide(context)), "4 minutes")
      return client.pipe(
        HttpClient.mapRequestEffect((request) =>
          token.pipe(
            Effect.mapBoth({
              onSuccess: (value) => HttpClientRequest.setHeader(request, "authorization", `Session ${value}`),
              onFailure: () =>
                new HttpClientError.HttpClientError({
                  reason: new HttpClientError.TransportError({
                    request,
                    description: `Check origin and repository write access, then run traits login --store ${origin}`
                  })
                })
            })
          )
        )
      )
    })
  )

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const supplied = yield* Effect.serviceOption(Sqlite.Sqlite)
    if (Option.isSome(supplied)) return Layer.succeed(Sqlite.Sqlite, supplied.value)
    // Preflight owns configuration diagnostics, including an absent config when starting MCP.
    const config = yield* TraitsConfig.load.pipe(Effect.orElseSucceed(() => undefined))
    const origin = config?.store?.url
    if (origin === undefined) return Layer.empty
    return Sqlite.remote(origin).pipe(Layer.provide(local(origin)))
  })
)
