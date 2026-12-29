import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Duration, Effect, Layer } from "effect"
import { AiError, EmbeddingModel } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"
import { TestClock } from "effect/testing"

import { AllowanceStore } from "../../../Allowance/index.ts"
import { Database } from "../../../Database/index.ts"
import { Money } from "../../../schema/index.ts"
import * as TempRepo from "../../../test/TempRepo.ts"
import * as TraitsSession from "../../../TraitsSession.ts"
import * as Embeddings from "../Embeddings.ts"
import { T as EmbeddingT } from "../Tables/index.ts"
import * as EmbeddingDatabase from "./EmbeddingDatabase.ts"
import * as TestEmbeddingModel from "./TestEmbeddingModel.ts"

const models = { decision: "openai/gpt", embedding: "openai/embed" } as const

/** A database of its own in the repository given, with an unlimited allowance. */
const funded = (root: string) =>
  Layer.effectDiscard(AllowanceStore.set(undefined, Money.Unlimited)).pipe(
    Layer.provideMerge(Layer.mergeAll(EmbeddingDatabase.layerAt(root), TraitsSession.layer)),
    Layer.provide(NodeServices.layer)
  )

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Embeddings", (it) => {
  it.effect("sends the model only the texts it has not embedded, and gives vectors in the order asked", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const requests: Array<ReadonlyArray<string>> = []
      const state = yield* Layer.build(
        Layer.mergeAll(
          funded(root),
          TempRepo.layer(root, { models }),
          TestEmbeddingModel.layer(["error", "pipe"], requests)
        )
      )
      const embed = (texts: ReadonlyArray<string>) => Embeddings.embed(texts).pipe(Effect.provide(state))
      const first = yield* embed(["error", "pipe", "error"])
      assert.deepEqual(requests, [["error", "pipe"]])
      assert.lengthOf(first, 3)
      assert.deepEqual(first[0], first[2])
      assert.closeTo(first[0]![1]!, 1, 0.01)
      assert.closeTo(first[1]![2]!, 1, 0.01)

      const second = yield* embed(["pipe", "both error and pipe"])
      assert.deepEqual(requests, [["error", "pipe"], ["both error and pipe"]])
      assert.deepEqual(second[0], first[1])
      const saved = yield* Database.use((db) => db.$count(EmbeddingT.embeddings)).pipe(Effect.provide(state))
      assert.strictEqual(saved, 3)
    })
  )

  it.effect("keeps another model's embeddings apart", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const requests: Array<ReadonlyArray<string>> = []
      const state = yield* Layer.build(Layer.mergeAll(funded(root), TestEmbeddingModel.layer(["error"], requests)))
      for (const embedding of ["openai/embed", "openai/other", "openai/embed"] as const) {
        yield* Embeddings.embed(["error"]).pipe(
          Effect.provide(TempRepo.layer(root, { models: { ...models, embedding } })),
          Effect.provide(state)
        )
      }
      assert.lengthOf(requests, 2)
    })
  )

  it.effect("fails without an embedding model, and asks for nothing when given no text", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const requests: Array<ReadonlyArray<string>> = []
      const state = yield* Layer.build(Layer.mergeAll(funded(root), TestEmbeddingModel.layer([], requests)))
      const unconfigured = yield* Embeddings.embed(["error"]).pipe(
        Effect.provide(TempRepo.layer(root)),
        Effect.provide(state),
        Effect.flip
      )
      assert.strictEqual(unconfigured._tag, "EmbeddingUnconfiguredError")
      const none = yield* Embeddings.embed([]).pipe(
        Effect.provide(TempRepo.layer(root, { models })),
        Effect.provide(state)
      )
      assert.deepEqual(none, [])
      assert.deepEqual(requests, [])
    })
  )

  it.effect("reports a failure only the user can fix as the embedding model's", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const exhausted = AiError.make({
        module: "Test",
        method: "embedMany",
        reason: AiError.QuotaExhaustedError.make({})
      })
      const failure = yield* Embeddings.embed(["error"]).pipe(
        Effect.provide([
          funded(root),
          TempRepo.layer(root, { models }),
          Layer.effect(EmbeddingModel.EmbeddingModel, EmbeddingModel.make({ embedMany: () => exhausted }))
        ]),
        Effect.flip
      )
      assert.deepInclude(failure, {
        _tag: "ProviderError",
        role: "embedding",
        problem: "Credits",
        model: { provider: "openai", model: "embed" }
      })
    })
  )

  it.effect("deletes an embedding nothing has read for the retention period", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const requests: Array<ReadonlyArray<string>> = []
      const state = yield* Layer.build(
        Layer.mergeAll(funded(root), TempRepo.layer(root, { models }), TestEmbeddingModel.layer([], requests))
      )
      const saved = Effect.fnUntraced(function* (texts: ReadonlyArray<string>) {
        yield* Embeddings.expire
        yield* Embeddings.embed(texts)
        return yield* Database.use((db) => db.$count(EmbeddingT.embeddings))
      }, Effect.provide(state))
      const initial = yield* saved(["kept", "dropped"])
      assert.strictEqual(initial, 2)
      yield* TestClock.adjust(Duration.days(20))
      const read = yield* saved(["kept"])
      assert.strictEqual(read, 2)
      yield* TestClock.adjust(Duration.days(20))
      const later = yield* saved([])
      assert.strictEqual(later, 1)
      assert.deepEqual(Array.flatten(requests), ["kept", "dropped"])
    })
  )
})
