import { describe, expect, it, layer } from "@effect/vitest"
import { env } from "@huggingface/transformers"
import { Array, Effect, Layer, Order } from "effect"
import { EmbeddingModel } from "effect/ai"

import * as EmbeddingGemma from "../Embedding/EmbeddingGemma.ts"
import { EmbeddingIdentity, make } from "../Embedding/EmbeddingIdentity.ts"
import { embedDocument, EmbeddingPrompt } from "../Embedding/EmbeddingPrompt.ts"
import * as TransformersEmbedding from "../Embedding/TransformersEmbedding.ts"
import * as Vector from "../util/Vector.ts"
import { isEmbeddingGemmaDownloaded } from "./isEmbeddingGemmaDownloaded.ts"

const documents = [
  {
    title: "Espresso",
    text: "Hot water is forced through finely ground coffee at about nine bars of pressure to brew a concentrated shot."
  },
  {
    title: "Cold brew",
    text: "Coarsely ground coffee steeps in cold water for twelve to twenty-four hours, then is strained, giving a smooth, low-acid drink."
  },
  {
    title: "Green tea",
    text: "Steep green tea leaves in water just below boiling for two to three minutes so the tea does not turn bitter."
  },
  {
    title: "Git rebase",
    text: "Rebasing replays your branch's commits on top of another branch, rewriting their history to make it linear."
  },
  {
    title: "Git merge",
    text: "Merging joins two branches with a merge commit that has both of their tips as parents, keeping each branch's history as it was."
  },
  {
    title: "Git bisect",
    text: "Bisect binary-searches the commit history, checking out commits between a good one and a bad one to find which introduced a bug."
  },
  {
    title: "Rust ownership",
    text: "Each value has a single owner, and the value is dropped when its owner goes out of scope; borrowing lends references without moving it."
  },
  {
    title: "Garbage collection",
    text: "A tracing collector periodically finds the objects no longer reachable from the program's roots and frees their memory."
  },
  {
    title: "TCP handshake",
    text: "A client sends SYN, the server answers SYN-ACK, and the client replies with ACK to open a connection."
  },
  {
    title: "DNS",
    text: "A resolver asks root, top-level domain and authoritative name servers in turn to translate a domain name into an IP address."
  },
  {
    title: "Photosynthesis",
    text: "Plants convert sunlight, water and carbon dioxide into glucose and oxygen in their chloroplasts."
  },
  {
    title: "Mitochondria",
    text: "The mitochondrion produces most of the cell's ATP through oxidative phosphorylation."
  },
  {
    title: "Black holes",
    text: "When a massive star collapses, gravity becomes so strong that not even light can escape the event horizon."
  },
  {
    title: "Neutron stars",
    text: "A neutron star is the dense core left after a supernova, so compact that a teaspoon of it would weigh a billion tonnes."
  },
  {
    title: "Volcanoes",
    text: "Magma rises through the crust and erupts as lava, ash and gas when pressure builds beneath the surface."
  },
  {
    title: "Offside rule",
    text: "In football, an attacker is offside if they are nearer the opponent's goal line than both the ball and the second-last defender."
  },
  {
    title: "Travelling",
    text: "In basketball, a player who takes more than two steps without dribbling the ball commits a travelling violation."
  },
  {
    title: "Compound interest",
    text: "Interest earned is added to the principal, so each period's interest is computed on a growing balance."
  },
  {
    title: "Inflation",
    text: "When prices rise across an economy, each unit of currency buys fewer goods and services than it did before."
  },
  {
    title: "French Revolution",
    text: "In 1789 the storming of the Bastille marked the start of a revolt against the monarchy in France."
  },
  {
    title: "American Revolution",
    text: "In 1776 thirteen colonies declared independence from Britain, and won it in a war that ended in 1783."
  },
  {
    title: "Sourdough",
    text: "Feed the starter with flour and water, then let the dough rise overnight before baking it in a hot oven."
  },
  {
    title: "Fresh pasta",
    text: "Knead flour and eggs into a stiff dough, rest it, then roll it thin and cut it into noodles."
  }
]

// Questions, each phrased without the words of the document that answers it, and with a near miss in the corpus.
const questions: ReadonlyArray<readonly [question: string, answer: string]> = [
  ["how do I make a strong concentrated coffee", "Espresso"],
  ["coffee that is less acidic and made without heat", "Cold brew"],
  ["why does my tea taste bitter", "Green tea"],
  ["make my branch history linear", "Git rebase"],
  ["combine two branches but keep both histories", "Git merge"],
  ["find which commit broke the build", "Git bisect"],
  ["how does Rust know when to free a value", "Rust ownership"],
  ["how does the JVM reclaim unused memory", "Garbage collection"],
  ["how is a network connection established", "TCP handshake"],
  ["how does a domain name become an IP address", "DNS"],
  ["how do plants make food from light", "Photosynthesis"],
  ["what is the powerhouse of the cell", "Mitochondria"],
  ["what happens when a star collapses", "Black holes"],
  ["what is left after a supernova", "Neutron stars"],
  ["why do mountains erupt", "Volcanoes"],
  ["when is a soccer player offside", "Offside rule"],
  ["walking with the ball in basketball", "Travelling"],
  ["how does my savings grow over time", "Compound interest"],
  ["why is everything getting more expensive", "Inflation"],
  ["when did the Bastille fall", "French Revolution"],
  ["when did the US become independent", "American Revolution"],
  ["how to bake bread with a starter", "Sourdough"],
  ["how to make noodles by hand", "Fresh pasta"]
]

/** The title of the document nearest each of the texts given, when both are embedded as documents. */
const nearest = Effect.fnUntraced(function* (texts: ReadonlyArray<string>) {
  const vectors = yield* Effect.forEach(documents, embedDocument, { concurrency: 1 })
  const asked = yield* Effect.forEach(texts, (text) => embedDocument({ text }), { concurrency: 1 })
  return Array.map(
    asked,
    (vector) =>
      Array.sort(
        Array.zip(documents, vectors),
        Order.mapInput(Order.Number, ([, other]: readonly [unknown, Vector.Vector]) =>
          Vector.cosineDistance(vector, other)
        )
      )[0]![0].title
  )
})

describe.skipIf(!isEmbeddingGemmaDownloaded)("embeddingGemma", () => {
  layer(EmbeddingGemma.layer, { timeout: 300_000 })((it) => {
    it.effect("says which model, weights and dimensions its embeddings are made with", () =>
      Effect.gen(function* () {
        const identity = yield* EmbeddingIdentity
        const expected = yield* make({ model: EmbeddingGemma.model, dtype: EmbeddingGemma.dtype, dimensions: 768 })

        expect(identity).toBe(expected)
      })
    )

    it.effect("gives its dimensions, and embeds text as vectors of length 1", () =>
      Effect.gen(function* () {
        const given = yield* EmbeddingModel.Dimensions
        const vector = yield* embedDocument({ title: "A title", text: "Some text." })

        expect(given).toBe(768)
        expect(vector).toHaveLength(768)
        expect(Vector.magnitude(vector)).toBeCloseTo(1, 4)
      })
    )

    it.effect("places each question nearest the document about what it asks, among near misses", () =>
      Effect.gen(function* () {
        const found = yield* nearest(Array.map(questions, ([question]) => question))

        expect(found).toStrictEqual(Array.map(questions, ([, answer]) => answer))
      })
    )

    it.effect("embeds the same text the same way, alone or among others", () =>
      Effect.gen(function* () {
        const alone = yield* embedDocument(documents[0]!)
        const again = yield* embedDocument(documents[0]!)
        const [among] = yield* Effect.forEach(documents, embedDocument, { concurrency: 1 })

        expect(again).toStrictEqual(alone)
        expect(among).toStrictEqual(alone)
      })
    )

    it.effect("embeds a document by its title as well as its text", () =>
      Effect.gen(function* () {
        const titled = yield* embedDocument({ title: "Mars", text: "The red planet." })
        const untitled = yield* embedDocument({ text: "The red planet." })

        expect(Vector.cosineSimilarity(titled, untitled)).toBeLessThan(0.99)
        expect(Vector.cosineSimilarity(titled, untitled)).toBeGreaterThan(0.5)
      })
    )
  })
})

describe("transformersEmbedding layer", () => {
  it.effect("fails with an EmbeddingModelLoadError when the model cannot be loaded", () =>
    Effect.gen(function* () {
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const allowed = env.allowRemoteModels
          env.allowRemoteModels = false
          return allowed
        }),
        (allowed) =>
          Effect.sync(() => {
            env.allowRemoteModels = allowed
          })
      )
      const error = yield* TransformersEmbedding.layer({
        model: "traits-test/missing",
        dtype: EmbeddingGemma.dtype
      }).pipe(Layer.provide(Layer.succeed(EmbeddingPrompt, EmbeddingGemma.prompt)), Layer.build, Effect.flip)

      expect(error._tag).toBe("EmbeddingModelLoadError")
      expect(error.model).toBe("traits-test/missing")
    }).pipe(Effect.scoped)
  )
})
