import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, Layer, pipe, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { AllowanceStore } from "../../../Allowance/index.ts"
import { Money } from "../../../schema/index.ts"
import * as TempRepo from "../../../test/TempRepo.ts"
import * as Trait from "../../../Trait/index.ts"
import * as TraitsSession from "../../../TraitsSession.ts"
import { candidatePairs } from "../candidatePairs.ts"
import * as TraitIndex from "../TraitIndex.ts"
import * as Vector from "../Vector.ts"
import * as EmbeddingDatabase from "./EmbeddingDatabase.ts"
import * as TestEmbeddingModel from "./TestEmbeddingModel.ts"

const models = { decision: "openai/gpt", embedding: "openai/embed" } as const

const pin = ({ name, subject }: { readonly name: string; readonly subject?: string }) =>
  pipe(
    { name, purpose: "Test.", ...(subject !== undefined && { subject }) },
    S.decodeEffect(Trait.Trait),
    Effect.flatMap((content) => Trait.pin({ path: `traits/${name}.md`, content }))
  )

const setup = Effect.fnUntraced(function* (words: ReadonlyArray<string>) {
  const root = yield* TempRepo.make({})
  const services = yield* Layer.build(
    Layer.mergeAll(TraitsSession.layer, TempRepo.layer(root, { models }), TestEmbeddingModel.layer(words, [])).pipe(
      Layer.provideMerge(EmbeddingDatabase.layerAt(root)),
      Layer.provide(NodeServices.layer)
    )
  )
  yield* AllowanceStore.set(undefined, Money.Unlimited).pipe(Effect.provide(services))
  return services
})

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("TraitIndex", (it) => {
  it.effect("pairs each trait only with the ones nearest it", () =>
    Effect.gen(function* () {
      const words = ["error", "pipe", "schema", "layer", "stream", "queue", "cache", "token", "glob", "regex", "table"]
      const services = yield* setup(words)
      const traits = yield* Effect.forEach(
        [...Array.map(words, (word) => ({ name: word, subject: word })), { name: "names", subject: "error" }],
        pin,
        { concurrency: "unbounded" }
      )
      const index = yield* TraitIndex.make(traits).pipe(Effect.provide(services))
      const pairs = candidatePairs({ index })
      const paths = Array.map(pairs, (pair) => `${pair.first.pin.path} ${pair.second.pin.path}`)
      assert.include(paths, "traits/error.md traits/names.md")
      assert.strictEqual(pairs[paths.indexOf("traits/error.md traits/names.md")]?.rank, 1)
      assert.isBelow(pairs.length, (traits.length * (traits.length - 1)) / 2)
    })
  )

  it.effect("pairs a trait in focus with the traits it is nearest to, as a search of every trait would", () =>
    Effect.gen(function* () {
      const entries = yield* Effect.forEach(
        [
          { name: "x", whole: [1, 0] },
          { name: "y", whole: [1, -0.1] },
          { name: "z", whole: [0.6, 0.8] }
        ],
        ({ name, whole }) =>
          Effect.map(pin({ name }), (trait) => ({
            trait,
            whole: Vector.normalize(Vector.fromNumbers(whole)),
            subject: undefined
          })),
        { concurrency: "unbounded" }
      )
      const paths = (focus?: ReadonlySet<string>) =>
        Array.map(
          candidatePairs({ index: { entries }, focus, neighbors: 1 }),
          (pair) => `${pair.first.pin.path} ${pair.second.pin.path}`
        )
      assert.deepEqual(paths(), ["traits/x.md traits/y.md", "traits/x.md traits/z.md"])
      assert.deepEqual(paths(new Set(["traits/x.md"])), paths())
      assert.deepEqual(paths(new Set(["traits/z.md"])), ["traits/x.md traits/z.md"])
    })
  )

  it.effect("finds the nearest of the indexed traits and no others", () =>
    Effect.gen(function* () {
      const services = yield* setup(["error", "pipe"])
      const traits = yield* Effect.forEach(
        [
          { name: "a", subject: "Error classes" },
          { name: "d", subject: "Pipelines" }
        ],
        pin,
        { concurrency: "unbounded" }
      )
      const nearest = yield* TraitIndex.make(traits).pipe(
        Effect.flatMap((index) => TraitIndex.nearest(index, "Where a pipe starts")),
        Effect.provide(services)
      )
      assert.deepEqual(
        Array.map(nearest, (neighbor) => neighbor.pin.path),
        ["traits/d.md", "traits/a.md"]
      )
    })
  )
})
