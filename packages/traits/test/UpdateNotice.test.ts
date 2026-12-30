import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import * as Clock from "effect/Clock"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HttpClient from "effect/http/HttpClient"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"

import PackageJson from "../package.json" with { type: "json" }
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Registry from "./Registry.ts"

describe("update notice", () => {
  it.effect("shows a fresh cached version without a lookup and returns a stale notice even when npm stalls", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const file = path.join(directory, "latest.json")
      let lookups = 0
      const read = UpdateNotice.cachedAt(directory).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          HttpClient.make(() =>
            Effect.gen(function* () {
              lookups++
              return yield* Effect.never
            })
          )
        )
      )
      const now = yield* Clock.currentTimeMillis
      for (const age of [0, 86_400_000]) {
        yield* fs.writeFileString(file, `{"version":"999.0.0","checked":${now - age}}`)
        const result = yield* read
        assert.deepEqual(result, Option.some(`Traits update available (${PackageJson.version} → 999.0.0).`))
        yield* Effect.yieldNow
        assert.strictEqual(lookups, age === 0 ? 0 : 1)
      }
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("says which release to update to, and nothing when npm has none later or cannot be asked", () =>
    Effect.gen(function* () {
      const notice = (registry: Layer.Layer<HttpClient.HttpClient>) =>
        UpdateNotice.UpdateNotice.pipe(Effect.provide(UpdateNotice.layer.pipe(Layer.provide(registry))))
      const later = yield* notice(Registry.layerLatest("999.0.0"))
      assert.deepEqual(later, Option.some(`Traits update available (${PackageJson.version} → 999.0.0).`))
      const same = yield* notice(Registry.layerLatest(PackageJson.version))
      assert.deepEqual(same, Option.none())
      const earlier = yield* notice(Registry.layerLatest("0.0.1"))
      assert.deepEqual(earlier, Option.none())
      const invalid = yield* notice(Registry.layerLatest("not a version"))
      assert.deepEqual(invalid, Option.none())
      const unreachable = yield* notice(Registry.layer(() => new Response("Service Unavailable", { status: 503 })))
      assert.deepEqual(unreachable, Option.none())
    })
  )
})
