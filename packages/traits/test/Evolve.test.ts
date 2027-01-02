import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Digest from "effect/crypto/Digest"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as S from "effect/Schema"
import { expectTypeOf } from "vite-plus/test"

import { evolve, EvolveInput, TraitReplacement } from "../Evolution/index.ts"
import { Reason } from "../schema/index.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const file = "traits/example.trait"
const original = '---\nname: example\npath: "**/*.ts"\npurpose: Explain why.\nassertion: Check this.\n---\n'
const removal: EvolveInput = { before: [file], reason: Reason.make("Remove example.") }

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))("Evolution.evolve", (it) => {
  it("accepts additions, removals and replacements but rejects an empty edit", () => {
    expectTypeOf<{ readonly reason: Reason }>().not.toExtend<EvolveInput>()
    expectTypeOf<{ readonly before: readonly []; readonly reason: Reason }>().not.toExtend<EvolveInput>()

    const valid = S.is(EvolveInput)
    const trait = { name: "example", purpose: "Explain why." }
    const draft = { directory: "traits", trait }
    const after = [draft]
    assert.isTrue(S.is(TraitReplacement)(draft))
    assert.isTrue(S.is(TraitReplacement)({ directory: ".", trait }))
    assert.isTrue(S.is(TraitReplacement)({ directory: "src", trait }))
    assert.isTrue(S.is(TraitReplacement)({ trait }))
    assert.isFalse(S.is(TraitReplacement)({ ...trait, directory: "traits" }))
    assert.isTrue(valid({ reason: removal.reason, after }))
    assert.isTrue(valid(removal))
    assert.isTrue(valid({ ...removal, after }))
    assert.isFalse(valid({ reason: removal.reason }))
    assert.isFalse(valid({ ...removal, after: [] }))
    assert.isFalse(valid({ ...removal, before: [], after }))
  })

  it.effect("restores the original when cancelled during backup verification", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ [file]: original })
      const services = yield* Layer.build(
        Layer.mergeAll(TempRepo.layer(root), TestDatabase.layerLockFromDirectory(root))
      )
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const reached = yield* Deferred.make<void>()
      const resume = yield* Deferred.make<void>()
      let verified = false
      const fiber = yield* evolve(removal).pipe(
        Effect.provideService(FileSystem.FileSystem, {
          ...fs,
          readFileString: (name, encoding) =>
            path.basename(name) === "original"
              ? Deferred.succeed(reached, undefined).pipe(
                  Effect.andThen(Deferred.await(resume)),
                  Effect.andThen(fs.readFileString(name, encoding)),
                  Effect.tap(() =>
                    Effect.sync(() => {
                      verified = true
                    })
                  )
                )
              : fs.readFileString(name, encoding)
        }),
        Effect.provide(services),
        Effect.forkChild
      )
      yield* Deferred.await(reached)
      // Request cancellation before releasing the paused operation, even if it is masked.
      fiber.interruptUnsafe()
      yield* Deferred.succeed(resume, undefined)
      const exit = yield* Fiber.await(fiber)
      assert.isTrue(Exit.hasInterrupts(exit))
      assert.isFalse(verified)
      const restored = yield* fs.readFileString(path.join(root, file))
      assert.strictEqual(restored, original)
    })
  )
})
