import { assert, describe, it } from "@effect/vitest"
import { Effect, Layer, Option } from "effect"
import type { HttpClient } from "effect/http"

import PackageJson from "../package.json" with { type: "json" }
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Registry from "./Registry.ts"

describe("update notice", () => {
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
