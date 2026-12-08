import { describe, expect, it } from "@effect/vitest"
import type * as Lance from "@lancedb/lancedb"
import { Array, Effect, Layer, Schema as S, String } from "effect"
import { EmbeddingModel } from "effect/ai"
import { Digest } from "effect/crypto"

import { EmbeddingIdentity } from "../Embedding/EmbeddingIdentity.ts"
import { EmbeddingPrompt } from "../Embedding/EmbeddingPrompt.ts"
import { Trait } from "../Trait/Trait.ts"
import * as TraitIndex from "../TraitIndex.ts"
import { tryVectorStore } from "../VectorStore/VectorStoreError.ts"
import { layerVectorDatabase } from "./layerVectorDatabase.ts"

const topics = ["brace", "import", "retry", "test"] as const

// Embeds text by which topics it mentions, in the dimensions given, keeping every text it is given.
const makeModel = (dimensions: number = topics.length) => {
  const embedded: Array<string> = []
  const layer = Layer.effect(
    EmbeddingModel.EmbeddingModel,
    EmbeddingModel.make({
      embedMany: ({ inputs }) =>
        Effect.sync(() => {
          embedded.push(...inputs)
          return {
            results: Array.map(inputs, (input) =>
              Array.makeBy(dimensions, (i) =>
                String.includes(topics[i % topics.length]!)(String.toLowerCase(input)) ? 1 : 0.01
              )
            ),
            usage: { inputTokens: undefined }
          }
        })
    })
  )
  return { embedded, layer }
}

const layerPrompt = Layer.succeed(EmbeddingPrompt, { prompt: ({ text }) => text })

const layer = Layer.mergeAll(layerPrompt, layerVectorDatabase, Digest.layerWebCrypto)

const decode = S.decodeUnknownEffect(S.NonEmptyArray(Trait))

const braces = {
  name: "brace-if-bodies",
  subject: "Bodies of if branches.",
  assertion: "Always brace them.",
  purpose: "Keep control flow explicit."
}
const imports = {
  name: "namespace-imports",
  subject: "Imports from local modules.",
  assertion: "Prefer a namespace import.",
  purpose: "Keep the origin of a name visible."
}
const retries = {
  name: "scheduled-retries",
  subject: "Retry behavior.",
  assertion: "Retry with a schedule.",
  purpose: "Avoid hand-written loops."
}
const guidance = { name: "valuable-tests", purpose: "Keep only the tests that protect behavior." }

const kept = (table: Lance.Table) =>
  tryVectorStore("read rows", () => table.query().select(["name", "identity", "digest"]).toArray()).pipe(
    Effect.flatMap(S.decodeUnknownEffect(S.Array(S.Struct({ name: S.String, identity: S.String, digest: S.String })))),
    Effect.map(Array.sort((a: { readonly name: string }, b: { readonly name: string }) => (a.name < b.name ? -1 : 1)))
  )

describe("trait index", () => {
  it.effect("embeds each trait by its subject and assertion, or by its purpose when it has neither", () => {
    const model = makeModel()
    return Effect.gen(function* () {
      const traits = yield* decode([braces, guidance])
      const table = yield* TraitIndex.sync("traits", traits)
      const rows = yield* kept(table)

      expect(model.embedded).toStrictEqual([
        "Bodies of if branches. Always brace them.",
        "Keep only the tests that protect behavior."
      ])
      expect(Array.map(rows, ({ name, identity }) => ({ name, identity }))).toStrictEqual([
        { name: "brace-if-bodies", identity: "a" },
        { name: "valuable-tests", identity: "a" }
      ])
    }).pipe(
      Effect.scoped,
      Effect.provideService(EmbeddingIdentity, "a"),
      Effect.provide(Layer.merge(layer, model.layer))
    )
  })

  it.effect("embeds nothing again when the traits are as they were", () => {
    const model = makeModel()
    return Effect.gen(function* () {
      const traits = yield* decode([braces, imports, retries])
      yield* TraitIndex.sync("traits", traits)
      const table = yield* TraitIndex.sync("traits", traits)
      const rows = yield* kept(table)

      expect(model.embedded).toHaveLength(3)
      expect(rows).toHaveLength(3)
    }).pipe(
      Effect.scoped,
      Effect.provideService(EmbeddingIdentity, "a"),
      Effect.provide(Layer.merge(layer, model.layer))
    )
  })

  it.effect("embeds only the traits that are new or changed, and removes those no longer given", () => {
    const model = makeModel()
    return Effect.gen(function* () {
      const before = yield* decode([braces, imports, retries])
      const after = yield* decode([braces, { ...imports, assertion: "Prefer named imports." }, guidance])
      const first = yield* TraitIndex.sync("traits", before).pipe(Effect.flatMap(kept))
      const second = yield* TraitIndex.sync("traits", after).pipe(Effect.flatMap(kept))
      const digests = Array.map(({ digest }: { readonly digest: string }) => digest)

      expect(Array.drop(model.embedded, 3)).toStrictEqual([
        "Imports from local modules. Prefer named imports.",
        "Keep only the tests that protect behavior."
      ])
      expect(Array.map(second, ({ name }) => name)).toStrictEqual([
        "brace-if-bodies",
        "namespace-imports",
        "valuable-tests"
      ])
      expect(digests(second)[0]).toBe(digests(first)[0])
      expect(digests(second)[1]).not.toBe(digests(first)[1])
    }).pipe(
      Effect.scoped,
      Effect.provideService(EmbeddingIdentity, "a"),
      Effect.provide(Layer.merge(layer, model.layer))
    )
  })

  it.effect("embeds every trait again when the embeddings are made another way", () => {
    const first = makeModel()
    const second = makeModel(6)
    return Effect.gen(function* () {
      const traits = yield* decode([braces, imports, retries])
      yield* TraitIndex.sync("traits", traits).pipe(
        Effect.provideService(EmbeddingIdentity, "a"),
        Effect.provide(first.layer)
      )
      const table = yield* TraitIndex.sync("traits", traits).pipe(
        Effect.provideService(EmbeddingIdentity, "b"),
        Effect.provide(second.layer)
      )
      const rows = yield* kept(table)
      const near = yield* TraitIndex.nearest(table, traits[0]).pipe(Effect.provide(second.layer))

      expect(second.embedded).toHaveLength(4)
      expect(Array.map(rows, ({ identity }) => identity)).toStrictEqual(["b", "b", "b"])
      expect(near).toHaveLength(2)
    }).pipe(Effect.scoped, Effect.provide(layer))
  })

  it.effect("gives the other traits nearest a trait, nearest first, without the trait of the same name", () => {
    const model = makeModel()
    return Effect.gen(function* () {
      const traits = yield* decode([braces, imports, retries, guidance])
      const [proposed] = yield* decode([
        { name: "unbraced-if-bodies", subject: "Bodies of if branches.", assertion: "Never brace them.", purpose: "x" }
      ])
      const table = yield* TraitIndex.sync("traits", traits)
      const forProposed = yield* TraitIndex.nearest(table, proposed)
      const forKept = yield* TraitIndex.nearest(table, traits[0])
      const distances = Array.map(forProposed, ({ _distance }) => _distance)

      expect(forProposed[0]?.name).toBe("brace-if-bodies")
      expect(forProposed[0]?._distance).toBeCloseTo(0, 5)
      expect(distances).toStrictEqual(Array.sort(distances, (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0)))
      expect(Array.map(forKept, ({ name }) => name)).not.toContain("brace-if-bodies")
      expect(forKept).toHaveLength(3)
    }).pipe(
      Effect.scoped,
      Effect.provideService(EmbeddingIdentity, "a"),
      Effect.provide(Layer.merge(layer, model.layer))
    )
  })

  it.effect("ranks the traits that share what a trait is about above those that do not", () => {
    const model = makeModel()
    return Effect.gen(function* () {
      const traits = yield* decode([braces, imports, retries, guidance])
      const [proposed] = yield* decode([
        { name: "retried-imports", subject: "Dynamic imports.", assertion: "Retry them when they fail.", purpose: "x" }
      ])
      const table = yield* TraitIndex.sync("traits", traits)
      const near = yield* TraitIndex.nearest(table, proposed)
      const names = Array.map(near, ({ name }) => name)

      expect(Array.sort(Array.take(names, 2), (a: string, b: string) => (a < b ? -1 : 1))).toStrictEqual([
        "namespace-imports",
        "scheduled-retries"
      ])
      expect(near[1]!._distance).toBeLessThan(near[2]!._distance)
      expect(Array.sort(Array.drop(names, 2), (a: string, b: string) => (a < b ? -1 : 1))).toStrictEqual([
        "brace-if-bodies",
        "valuable-tests"
      ])
    }).pipe(
      Effect.scoped,
      Effect.provideService(EmbeddingIdentity, "a"),
      Effect.provide(Layer.merge(layer, model.layer))
    )
  })

  it.effect("gives at most 10 traits, or as many as asked for", () => {
    const model = makeModel()
    return Effect.gen(function* () {
      const traits = yield* decode(
        Array.map(String.split("abcdefghijklmn", ""), (letter) => ({
          name: `import-rule-${letter}`,
          purpose: `Imports, rule ${letter}.`
        }))
      )
      const table = yield* TraitIndex.sync("traits", traits)
      const ten = yield* TraitIndex.nearest(table, traits[0])
      const three = yield* TraitIndex.nearest(table, traits[0], { limit: 3 })

      expect(ten).toHaveLength(10)
      expect(three).toHaveLength(3)
    }).pipe(
      Effect.scoped,
      Effect.provideService(EmbeddingIdentity, "a"),
      Effect.provide(Layer.merge(layer, model.layer))
    )
  })
})
