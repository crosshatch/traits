import { describe, expect, it } from "@effect/vitest"
import type * as Lance from "@lancedb/lancedb"
import { Array, Effect, Exit, Layer, Schema as S, Stream } from "effect"
import { AiError, EmbeddingModel } from "effect/ai"

import * as EmbeddingGemma from "../Embedding/EmbeddingGemma.ts"
import { make } from "../Embedding/EmbeddingIdentity.ts"
import { EmbeddingModelLoadError } from "../Embedding/EmbeddingModelLoadError.ts"
import { embedDocument, EmbeddingPrompt } from "../Embedding/EmbeddingPrompt.ts"
import * as Vector from "../util/Vector.ts"
import { vectorSearch } from "../VectorStore/search.ts"
import * as VectorDatabase from "../VectorStore/VectorDatabase.ts"
import { tryVectorStore, VectorStoreError } from "../VectorStore/VectorStoreError.ts"
import * as VectorTable from "../VectorStore/VectorTable.ts"
import { layerVectorDatabase } from "./layerVectorDatabase.ts"

// Embeds each text as [its length, 1], keeping every batch the model is given.
const makeRecordingModel = () => {
  const batches: Array<ReadonlyArray<string>> = []
  const layer = Layer.effect(
    EmbeddingModel.EmbeddingModel,
    EmbeddingModel.make({
      embedMany: ({ inputs }) =>
        Effect.sync(() => {
          batches.push([...inputs])
          return {
            results: Array.map(inputs, (input) => [input.length, 1]),
            usage: { inputTokens: undefined }
          }
        })
    })
  )
  return { batches, layer }
}

const layerGemmaPrompt = Layer.succeed(EmbeddingPrompt, EmbeddingGemma.prompt)

// Rows whose cosine distances from `north` are known exactly, or nearly: 0, 0.2, 0.4, 1 and 2.
const north = [1, 0, 0, 0]
const compass = [
  { id: 1, title: "Mill race", vector: [1, 0, 0, 0] },
  { id: 2, title: "Night wind", vector: [0.8, 0.6, 0, 0] },
  { id: 3, title: "Grain barges", vector: [0.6, 0.8, 0, 0] },
  { id: 4, title: "Sunrise", vector: [0, 1, 0, 0] },
  { id: 5, title: "Migration", vector: [-1, 0, 0, 0] }
]

const Result = S.Struct({ id: S.Finite, title: S.String, _distance: S.Finite })
const search = vectorSearch(Result)

const ids = Array.map(({ id }: { readonly id: number }) => id)

const count = (table: Lance.Table, predicate?: string) =>
  tryVectorStore("count rows", () => table.countRows(predicate), table.name)

describe("vector", () => {
  it("takes the dot product over the coordinates both vectors have", () => {
    expect(Vector.dot([1, 2, 3], [4, 5, 6])).toBe(32)
    expect(Vector.dot([1, 2, 3], [4, 5])).toBe(14)
    expect(Vector.dot([], [1, 2])).toBe(0)
  })

  it("measures length", () => {
    expect(Vector.magnitude([3, 4])).toBe(5)
    expect(Vector.magnitude([0, 0, 0])).toBe(0)
  })

  it("normalizes to length 1, leaving a vector with no length as it is", () => {
    const unit = Vector.normalize([3, 4])

    expect(unit).toStrictEqual([0.6, 0.8])
    expect(Vector.magnitude(unit)).toBeCloseTo(1)
    expect(Vector.magnitude(Vector.normalize([-2, 7, 0.5, 11]))).toBeCloseTo(1)
    expect(Vector.normalize([0, 0])).toStrictEqual([0, 0])
  })

  it("measures the angle between vectors, whatever their lengths", () => {
    expect(Vector.cosineSimilarity([1, 2], [2, 4])).toBeCloseTo(1)
    expect(Vector.cosineSimilarity([1, 0], [0, 2])).toBe(0)
    expect(Vector.cosineSimilarity([1, 1], [-3, -3])).toBeCloseTo(-1)
    expect(Vector.cosineSimilarity([1, 0], [1, 1])).toBeCloseTo(Math.SQRT1_2)
    expect(Vector.cosineSimilarity([0, 0], [1, 0])).toBe(0)
  })

  it("measures cosine distance from 0, the same way, to 2, the opposite way", () => {
    expect(Vector.cosineDistance([1, 1], [2, 2])).toBeCloseTo(0)
    expect(Vector.cosineDistance([1, 0], [0, 1])).toBeCloseTo(1)
    expect(Vector.cosineDistance([1, 0], [-1, 0])).toBeCloseTo(2)
  })

  it("decodes only finite coordinates", () => {
    const decode = S.decodeUnknownExit(Vector.Vector)

    expect(Exit.isSuccess(decode([0.5, -1, 0]))).toBeTruthy()
    expect(Exit.isFailure(decode([0.5, Number.NaN]))).toBeTruthy()
    expect(Exit.isFailure(decode([Number.POSITIVE_INFINITY]))).toBeTruthy()
    expect(Exit.isFailure(decode(["1"]))).toBeTruthy()
  })
})

describe("errors", () => {
  it("say which operation, and which table, failed", () => {
    const cause = new Error("boom")

    expect(VectorStoreError.make({ operation: "connect", cause }).message).toBe("The vector store failed to connect.")
    expect(VectorStoreError.make({ operation: "upsert rows", table: "docs", cause }).message).toBe(
      "The vector store failed to upsert rows in table docs."
    )
    expect(EmbeddingModelLoadError.make({ model: "some/model", cause }).message).toBe(
      "The embedding model some/model could not be loaded."
    )
  })

  it.effect("turn a rejected LanceDB call into a VectorStoreError, keeping its cause", () =>
    Effect.gen(function* () {
      const cause = new Error("boom")
      const withTable = yield* Effect.flip(tryVectorStore("count rows", () => Promise.reject(cause), "docs"))
      const withoutTable = yield* Effect.flip(tryVectorStore("connect", () => Promise.reject(cause)))

      expect(withTable).toBeInstanceOf(VectorStoreError)
      expect(withTable).toMatchObject({ operation: "count rows", table: "docs", cause })
      expect(withoutTable).not.toHaveProperty("table")
    })
  )

  it.effect("let a LanceDB call that resolves succeed with its value", () =>
    Effect.gen(function* () {
      const value = yield* tryVectorStore("connect", () => Promise.resolve(1))

      expect(value).toBe(1)
    })
  )
})

describe("embeddingGemma prompt", () => {
  it("phrases a document as the model was trained on", () => {
    expect(EmbeddingGemma.documentPrompt({ title: "Mars", text: "Red." })).toBe("title: Mars | text: Red.")
    expect(EmbeddingGemma.documentPrompt({ text: "Red." })).toBe("title: none | text: Red.")
    expect(EmbeddingGemma.documentPrompt({ title: undefined, text: "Red." })).toBe("title: none | text: Red.")
  })
})

describe("embedding identity", () => {
  const options = { model: "some/model", dtype: "q4", dimensions: 768 } as const

  it.effect("differs whenever the model, its weights, the dimensions kept or the prompt do", () =>
    Effect.gen(function* () {
      const identity = yield* make(options)
      const again = yield* make(options)
      const otherModel = yield* make({ ...options, model: "other/model" })
      const otherDtype = yield* make({ ...options, dtype: "fp32" })
      const otherDimensions = yield* make({ ...options, dimensions: 256 })
      const otherPrompt = yield* make(options).pipe(
        Effect.provideService(EmbeddingPrompt, EmbeddingPrompt.of({ prompt: ({ text }) => text }))
      )

      expect(again).toBe(identity)
      expect(otherModel).not.toBe(identity)
      expect(otherDtype).not.toBe(identity)
      expect(otherDimensions).not.toBe(identity)
      expect(otherPrompt).not.toBe(identity)
    }).pipe(Effect.provide(layerGemmaPrompt))
  )

  it.effect("says how text is phrased", () =>
    Effect.gen(function* () {
      const identity = yield* make(options)

      expect(identity).toContain(EmbeddingGemma.documentPrompt({ title: "{title}", text: "{text}" }))
    }).pipe(Effect.provide(layerGemmaPrompt))
  )
})

describe("embed", () => {
  it.effect("phrases a document with the prompt of the model in use", () => {
    const { batches, layer } = makeRecordingModel()
    return Effect.gen(function* () {
      yield* embedDocument({ title: "Mars", text: "Red." })
      yield* embedDocument({ text: "Untitled." })

      expect(batches).toStrictEqual([["title: Mars | text: Red."], ["title: none | text: Untitled."]])
    }).pipe(Effect.provide(Layer.merge(layer, layerGemmaPrompt)))
  })

  it.effect("embeds documents each alone, giving their vectors in the order given", () => {
    const { batches, layer } = makeRecordingModel()
    return Effect.gen(function* () {
      const vectors = yield* Effect.forEach(
        [{ text: "a" }, { text: "abc" }, { title: "t", text: "ab" }],
        embedDocument,
        {
          concurrency: 1
        }
      )

      expect(batches).toStrictEqual([["a"], ["abc"], ["t|ab"]])
      expect(vectors).toStrictEqual([
        [1, 1],
        [3, 1],
        [4, 1]
      ])
    }).pipe(
      Effect.provide(
        Layer.merge(
          layer,
          Layer.succeed(EmbeddingPrompt, {
            prompt: ({ title, text }) => (title === undefined ? text : `${title}|${text}`)
          })
        )
      )
    )
  })

  it.effect("embeds no documents without asking the model", () => {
    const { batches, layer } = makeRecordingModel()
    return Effect.gen(function* () {
      const vectors = yield* Effect.forEach([], embedDocument, { concurrency: 1 })

      expect(vectors).toStrictEqual([])
      expect(batches).toStrictEqual([])
    }).pipe(Effect.provide(Layer.merge(layer, layerGemmaPrompt)))
  })

  it.effect("fails with the model's error", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(embedDocument({ text: "anything" }))

      expect(error._tag).toBe("AiError")
    }).pipe(
      Effect.provide(
        Layer.merge(
          layerGemmaPrompt,
          Layer.effect(
            EmbeddingModel.EmbeddingModel,
            EmbeddingModel.make({
              embedMany: () =>
                Effect.fail(
                  AiError.make({
                    module: "Test",
                    method: "embedMany",
                    reason: AiError.UnknownError.make({ description: "down" })
                  })
                )
            })
          )
        )
      )
    )
  )
})

describe("vector database", () => {
  it.effect("lists its tables in lexicographical order", () =>
    Effect.gen(function* () {
      yield* VectorTable.create("b", compass)
      yield* VectorTable.create("a", compass)
      yield* VectorTable.create("c", compass)
      const names = yield* Stream.runCollect(VectorDatabase.tables)

      expect(names).toStrictEqual(["a", "b", "c"])
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("fails with a VectorStoreError when it cannot connect", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        VectorDatabase.VectorDatabase.use(() => Effect.void).pipe(
          Effect.provide(VectorDatabase.layer("unsupported-scheme://nowhere"))
        )
      )

      expect(error).toBeInstanceOf(VectorStoreError)
      expect(error.operation).toBe("connect")
    })
  )
})

describe("vector table", () => {
  it.effect("creates a table that can be opened again, with its rows", () =>
    Effect.gen(function* () {
      yield* Effect.scoped(VectorTable.create("compass", compass))
      const table = yield* VectorTable.open("compass")
      const rows = yield* count(table)

      expect(table.name).toBe("compass")
      expect(rows).toBe(compass.length)
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("fails to create a table that exists, unless told to overwrite or open it", () =>
    Effect.gen(function* () {
      yield* VectorTable.create("compass", compass)
      const error = yield* Effect.flip(VectorTable.create("compass", compass, { mode: "create" }))
      const kept = yield* VectorTable.create("compass", Array.take(compass, 1), { mode: "exist_ok" })
      const keptRows = yield* count(kept)
      const replaced = yield* VectorTable.create("compass", Array.take(compass, 1), { mode: "overwrite" })
      const replacedRows = yield* count(replaced)

      expect(error).toBeInstanceOf(VectorStoreError)
      expect(error).toMatchObject({ operation: "create the table", table: "compass" })
      expect(keptRows).toBe(compass.length)
      expect(replacedRows).toBe(1)
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("closes a table when the scope closes", () =>
    Effect.gen(function* () {
      const table = yield* Effect.scoped(VectorTable.create("compass", compass))

      expect(table.isOpen()).toBeFalsy()
    }).pipe(Effect.provide(layerVectorDatabase))
  )

  it.effect("replaces the rows that match on the columns given, and adds the rest", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      yield* VectorTable.upsert(table, "id", [
        { id: 1, title: "Mill pond", vector: [0, 0, 0, 1] },
        { id: 6, title: "Due north", vector: [1, 0, 0, 0] }
      ])
      yield* VectorTable.upsert(table, ["id"], [{ id: 2, title: "Day wind", vector: [0.8, 0.6, 0, 0] }])
      const rows = yield* count(table)
      const near = yield* search(table, { vector: north, distanceType: "cosine", limit: 2 })
      const renamed = yield* count(table, "title = 'Mill race' OR title = 'Night wind'")

      expect(rows).toBe(6)
      expect(Array.map(near, ({ title }) => title)).toStrictEqual(["Due north", "Day wind"])
      expect(renamed).toBe(0)
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("removes the rows that match a predicate, which are no longer found", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      yield* VectorTable.remove(table, "id IN (1, 2)")
      const rows = yield* count(table)
      const near = yield* search(table, { vector: north, distanceType: "cosine", limit: 1 })

      expect(rows).toBe(3)
      expect(ids(near)).toStrictEqual([3])
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("fails with a VectorStoreError when a table is missing", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(VectorTable.open("missing"))

      expect(error).toBeInstanceOf(VectorStoreError)
      expect(error).toMatchObject({ operation: "open the table", table: "missing" })
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )
})

describe("vector search", () => {
  it.effect("ranks rows nearest first, with their cosine distances", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const near = yield* search(table, { vector: north, distanceType: "cosine" })

      expect(ids(near)).toStrictEqual([1, 2, 3, 4, 5])

      Array.forEach(near, ({ _distance }, i) =>
        expect(_distance).toBeCloseTo(Vector.cosineDistance(north, compass[i]!.vector), 5)
      )
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("measures distance as asked: squared euclidean for `l2`, and one less the dot product for `dot`", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const vector = [2, 0, 0, 0]
      const l2 = yield* search(table, { vector, distanceType: "l2" })
      const dot = yield* search(table, { vector, distanceType: "dot" })
      const cosine = yield* search(table, { vector, distanceType: "cosine" })
      const unset = yield* search(table, { vector })
      const distances = Array.map(({ _distance }: (typeof l2)[number]) => _distance)

      expect(ids(l2)).toStrictEqual([1, 2, 3, 4, 5])

      Array.forEach(distances(l2), (distance, i) => expect(distance).toBeCloseTo([1, 1.8, 2.6, 5, 9][i]!, 5))

      expect(ids(dot)).toStrictEqual([1, 2, 3, 4, 5])

      Array.forEach(distances(dot), (distance, i) => expect(distance).toBeCloseTo([-1, -0.6, -0.2, 1, 3][i]!, 5))
      Array.forEach(distances(cosine), (distance, i) => expect(distance).toBeCloseTo([0, 0.2, 0.4, 1, 2][i]!, 5))

      expect(distances(unset)).toStrictEqual(distances(l2))
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("drops rows at or past `maxDistance`, and nearer than `minDistance`", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const options = { vector: north, distanceType: "cosine" } as const
      const below = yield* search(table, { ...options, maxDistance: 1 })
      const atOrAbove = yield* search(table, { ...options, minDistance: 1 })
      const between = yield* search(table, { ...options, minDistance: 0.1, maxDistance: 0.5 })
      const none = yield* search(table, { ...options, maxDistance: 0 })

      expect(ids(below)).toStrictEqual([1, 2, 3])
      expect(ids(atOrAbove)).toStrictEqual([4, 5])
      expect(ids(between)).toStrictEqual([2, 3])
      expect(none).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("gives at most `limit` rows, 10 by default", () =>
    Effect.gen(function* () {
      const rows = Array.makeBy(15, (i) => ({ id: i, title: `${i}`, vector: [1, i] }))
      const table = yield* VectorTable.create("many", rows)
      const two = yield* search(table, { vector: [1, 0], limit: 2 })
      const all = yield* search(table, { vector: [1, 0] })

      expect(ids(two)).toStrictEqual([0, 1])
      expect(all).toHaveLength(10)
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("gives only rows that match `where`", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const near = yield* search(table, { vector: north, where: "id != 1 AND title != 'Sunrise'" })

      expect(ids(near)).toStrictEqual([2, 3, 5])
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("gives only the columns selected, with the distance only when it is selected", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const select = (select: ReadonlyArray<string>) =>
        vectorSearch(S.Record(S.String, S.Unknown))(table, { vector: north, select, limit: 1 })
      const title = yield* select(["title"])
      const withDistance = yield* select(["title", "_distance"])

      expect(title).toStrictEqual([{ title: "Mill race" }])
      expect(withDistance).toStrictEqual([{ title: "Mill race", _distance: 0 }])
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("searches the vector column given, as a table with more than one needs", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create(
        "two",
        Array.map(compass, (row) => ({ ...row, reversed: new Float32Array(Array.reverse(row.vector)) }))
      )
      const options = { vector: north, distanceType: "cosine", maxDistance: 0.5 } as const
      const byVector = yield* search(table, { ...options, column: "vector" })
      const byReversed = yield* search(table, { ...options, column: "reversed" })
      const unsaid = yield* Effect.flip(search(table, options))

      expect(ids(byVector)).toStrictEqual([1, 2, 3])
      expect(byReversed).toStrictEqual([])
      expect(unsaid._tag).toBe("VectorStoreError")
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("fails with a VectorStoreError when the vector has the wrong number of dimensions", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const error = yield* Effect.flip(search(table, { vector: [1, 0] }))

      expect(error).toBeInstanceOf(VectorStoreError)
      expect(error).toMatchObject({ operation: "search by vector", table: "compass" })
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )

  it.effect("decodes results by the schema given", () =>
    Effect.gen(function* () {
      const table = yield* VectorTable.create("compass", compass)
      const error = yield* Effect.flip(
        vectorSearch(S.Struct({ id: S.String }))(table, { vector: north, select: ["id"] })
      )

      expect(error._tag).toBe("SchemaError")
    }).pipe(Effect.scoped, Effect.provide(layerVectorDatabase))
  )
})
