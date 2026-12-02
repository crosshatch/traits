import {
  Array,
  Cache,
  type Cause,
  Context,
  Effect,
  Layer,
  Option,
  pipe,
  Record,
  Ref,
  RequestResolver,
  String
} from "effect"
import { EmbeddingModel } from "effect/ai"
import type { Digest } from "effect/crypto"
import { KeyValueStore } from "effect/persistence"

import type { TraitSubject } from "../Trait/TraitSubject.ts"
import { hash } from "../util/hash.ts"
import type { Evidence } from "./Evidence.ts"
import type { QuestionId } from "./QuestionId.ts"

/** Leaves out of a run the subject questions whose subject is clearly unlike what is checked, so the model is not asked them. How alike a subject and what is checked are is the cosine similarity of their embeddings. A run without a gate asks every subject question. */
export class SimilarityGate extends Context.Service<
  SimilarityGate,
  {
    /** The subjects, by ID, that the evidence is less alike than the threshold, each with how alike they are. A subject whose embedding, or the evidence's, cannot be had is not among them, so it is asked about. */
    readonly dissimilar: (options: {
      readonly subjects: Readonly<Record<QuestionId, TraitSubject>>
      readonly evidence: Evidence
    }) => Effect.Effect<Readonly<Record<QuestionId, number>>, never, Digest.Digest>
  }
>()("traits/TraitRun/SimilarityGate") {}

// Embedding models take a limited number of tokens, such as 8,192 for OpenAI's or 2,048 for small local ones, and the start of a segment says the most about what it is.
const charactersEmbedded = 8_000

/** What is embedded for the evidence: its location, which often tells what kind of file it is, and the start of its target. */
const textOf = (evidence: Evidence) =>
  pipe(`${evidence.location}\n${evidence.target}`, String.slice(0, charactersEmbedded))

const cosine = (a: Float32Array, b: Float32Array) => {
  let dot = 0
  let aa = 0
  let bb = 0
  for (const [i, x] of a.entries()) {
    const y = b[i]
    if (y === undefined) {
      break
    }
    dot += x * y
    aa += x * x
    bb += y * y
  }
  return aa === 0 || bb === 0 ? 0 : dot / Math.sqrt(aa * bb)
}

// Raised with a change to what is embedded for a text, so that embeddings made before it are made again.
const version = 1

// Every subject of a run, and the segments of the files being checked at the time, stay in memory.
const embeddingsInMemory = 4_096

// Every subject is embedded at once when a run starts, and a local server observed to fail a request of 619 at times.
const textsPerRequest = 64

/** A gate that leaves out subjects less alike the evidence than the threshold. Embeddings are kept in the key-value store by a digest of the text, as raw 32-bit floats, so a text is embedded once for good. Without a model, only embeddings already kept are used: for an estimate, which must not cost anything. When the model or the store fails, a warning says so once, and the subjects it would have judged are asked about. */
export const make = Effect.fnUntraced(function* (options: {
  /** The cosine similarity, from -1 to 1, below which a subject is not asked about. */
  readonly threshold: number
  /** The model that embeds what is not already kept; nothing more is embedded when omitted. */
  readonly model?: EmbeddingModel.EmbeddingModel | undefined
}) {
  // One resolver for the gate, so that texts embedded at the same time are sent together.
  const resolver =
    options.model === undefined ? undefined : RequestResolver.batchN(options.model.resolver, textsPerRequest)
  const store = yield* KeyValueStore.KeyValueStore
  const warned = yield* Ref.make(false)
  const warnOnce = (cause: Cause.Cause<unknown>) =>
    Effect.flatMap(Ref.getAndSet(warned, true), (already) =>
      already
        ? Effect.void
        : Effect.logWarning("The similarity gate could not embed a text, so its subject questions are asked.", cause)
    )
  const embed = Effect.fnUntraced(function* (text: string) {
    const key = yield* hash({ version, text })
    const kept = yield* store.getUint8Array(key)
    if (kept !== undefined) {
      // Copied, since the bytes read may not start where a float can.
      return Option.some(new Float32Array(kept.slice().buffer))
    }
    if (resolver === undefined) {
      return Option.none<Float32Array>()
    }
    const { vector } = yield* Effect.request(new EmbeddingModel.EmbeddingRequest({ input: text }), resolver).pipe(
      // A failure the provider would not repeat should not leave a subject asked of every segment.
      Effect.retry({ times: 2 })
    )
    const embedded = Float32Array.from(vector)
    yield* store.set(key, new Uint8Array(embedded.buffer))
    return Option.some(embedded)
  })
  const embeddings = yield* Cache.make({
    lookup: (text: string) =>
      embed(text).pipe(Effect.catchCause((cause) => Effect.as(warnOnce(cause), Option.none<Float32Array>()))),
    capacity: embeddingsInMemory,
    requireServicesAt: "lookup"
  })
  return SimilarityGate.of({
    dissimilar: Effect.fnUntraced(function* ({ evidence, subjects }) {
      const target = yield* Cache.get(embeddings, textOf(evidence))
      if (Option.isNone(target)) {
        return {}
      }
      const similarities = yield* Effect.forEach(
        Record.toEntries(subjects),
        ([id, subject]) =>
          Effect.map(Cache.get(embeddings, subject), (embedded) =>
            Option.map(embedded, (vector) => [id, cosine(vector, target.value)] as const)
          ),
        // Concurrent embeddings are sent to the model together.
        { concurrency: "unbounded" }
      )
      return Record.fromEntries(
        Array.filter(Array.getSomes(similarities), ([, similarity]) => similarity < options.threshold)
      )
    })
  })
})

/** A gate that embeds with the embedding model, keeping its embeddings in the key-value store. */
export const layer = (threshold: number) =>
  Layer.effect(
    SimilarityGate,
    Effect.flatMap(Effect.service(EmbeddingModel.EmbeddingModel), (model) => make({ threshold, model }))
  )

/** A gate that only uses the embeddings already kept in the key-value store, and never asks a model: for an estimate whose model would cost something. */
export const layerKept = (threshold: number) => Layer.effect(SimilarityGate, make({ threshold }))
