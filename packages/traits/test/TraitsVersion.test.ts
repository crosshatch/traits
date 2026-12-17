import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, SemVer } from "effect"

import * as TraitsVersion from "../TraitsVersion.ts"
import * as Registry from "./Registry.ts"

describe("TraitsVersion", () => {
  it.effect("offers a later release, and nothing when npm has none or cannot be asked", () =>
    Effect.gen(function* () {
      const available = (registry: ReturnType<typeof Registry.layer>) =>
        TraitsVersion.updateAvailable.pipe(Effect.map(Option.map(SemVer.format)), Effect.provide(registry))
      assert.deepEqual(yield* available(Registry.layerLatest("999.0.0")), Option.some("999.0.0"))
      assert.deepEqual(yield* available(Registry.layerLatest(SemVer.format(TraitsVersion.current))), Option.none())
      assert.deepEqual(yield* available(Registry.layerLatest("0.0.1")), Option.none())
      assert.deepEqual(yield* available(Registry.layerLatest("not a version")), Option.none())
      assert.deepEqual(
        yield* available(Registry.layer(() => new Response("Service Unavailable", { status: 503 }))),
        Option.none()
      )
    })
  )
})
