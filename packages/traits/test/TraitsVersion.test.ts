import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, SemVer } from "effect"

import * as TraitsVersion from "../TraitsVersion.ts"
import * as Registry from "./Registry.ts"

describe("version checks", () => {
  it.effect("offers a later release, and nothing when npm has none or cannot be asked", () =>
    Effect.gen(function* () {
      const available = (registry: ReturnType<typeof Registry.layer>) =>
        TraitsVersion.updateAvailable.pipe(Effect.map(Option.map(SemVer.format)), Effect.provide(registry))
      const later = yield* available(Registry.layerLatest("999.0.0"))
      assert.deepEqual(later, Option.some("999.0.0"))
      const same = yield* TraitsVersion.current.pipe(SemVer.format, Registry.layerLatest, available)
      assert.deepEqual(same, Option.none())
      const earlier = yield* available(Registry.layerLatest("0.0.1"))
      assert.deepEqual(earlier, Option.none())
      const invalid = yield* available(Registry.layerLatest("not a version"))
      assert.deepEqual(invalid, Option.none())
      const unreachable = yield* available(Registry.layer(() => new Response("Service Unavailable", { status: 503 })))
      assert.deepEqual(unreachable, Option.none())
    })
  )

  it.effect("says which release to update to, and nothing when the one running is the latest", () =>
    Effect.gen(function* () {
      const notice = yield* TraitsVersion.updateNotice.pipe(Effect.provide(Registry.layerLatest("999.0.0")))
      const running = SemVer.format(TraitsVersion.current)
      assert.deepEqual(notice, Option.some(`Traits update available (${running} → 999.0.0).`))
      const none = yield* TraitsVersion.updateNotice.pipe(Effect.provide(Registry.layerLatest(running)))
      assert.deepEqual(none, Option.none())
    })
  )
})
