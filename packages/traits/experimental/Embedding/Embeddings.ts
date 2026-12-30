import { and, eq, inArray, lt } from "drizzle-orm"
import * as EmbeddingModel from "effect/ai/EmbeddingModel"
import * as Array from "effect/Array"
import * as Clock from "effect/Clock"
import * as Digest from "effect/crypto/Digest"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"

import * as Database from "../../Database/index.ts"
import { ProviderError, retryRateLimited } from "../../Provider/index.ts"
import { CurrentTraitsConfig } from "../../TraitsConfig/index.ts"
import { EmbeddingUnconfiguredError } from "./EmbeddingUnconfiguredError.ts"
import { T } from "./Tables/index.ts"
import * as Vector from "./Vector.ts"

/** How long an embedding nothing has read is kept. */
export const retention = Duration.days(30)

const lookupSize = 500
const requestSize = 96

const digest = Effect.fnUntraced(function* (text: string) {
  const crypto = yield* Digest.Digest
  return yield* crypto.digestHex(Digest.sha256, new TextEncoder().encode(text))
})

/**
 * The normalized embedding of each text, in the order given, under the configured embedding model. A text embedded
 * before is read from the database, keyed by the model and the digest of the text, and only the rest are sent to the
 * model. A failure only the user can fix becomes a `ProviderError`.
 */
export const embed = Effect.fn("Embeddings.embed")(function* (texts: ReadonlyArray<string>) {
  const { models } = yield* CurrentTraitsConfig
  const configured = models.embedding
  if (configured === undefined) {
    return yield* EmbeddingUnconfiguredError.make({})
  }
  if (Array.isReadonlyArrayEmpty(texts)) {
    return Array.empty<Vector.Vector>()
  }
  const db = yield* Database.Database
  const digests = yield* Effect.forEach(texts, digest, { concurrency: "unbounded" })
  const textOf = new Map(Array.zip(digests, texts))
  const saved = yield* Database.findModel(configured)
  const now = yield* Clock.currentTimeMillis
  const vectors = new Map<string, Vector.Vector>()
  const stale: Array<number> = []
  if (saved !== undefined) {
    for (const chunk of Array.chunksOf([...textOf.keys()], lookupSize)) {
      const rows = yield* db
        .select({
          id: T.embeddings.id,
          digest: T.embeddings.digest,
          vector: T.embeddings.vector,
          used: T.embeddings.used
        })
        .from(T.embeddings)
        .where(and(eq(T.embeddings.model, saved.id), inArray(T.embeddings.digest, chunk)))
      for (const row of rows) {
        vectors.set(row.digest, row.vector)
        if (row.used < now - Duration.toMillis(Duration.days(1))) {
          stale.push(row.id)
        }
      }
    }
  }
  for (const chunk of Array.chunksOf(stale, lookupSize)) {
    yield* db.update(T.embeddings).set({ used: now }).where(inArray(T.embeddings.id, chunk))
  }
  const missing = Array.filter([...textOf.keys()], (key) => !vectors.has(key))
  if (Array.isArrayNonEmpty(missing)) {
    const model = saved ?? (yield* Database.saveModel(configured))
    if (model === undefined) {
      return yield* Effect.die("The embedding model was not saved")
    }
    const embedder = yield* EmbeddingModel.EmbeddingModel
    for (const chunk of Array.chunksOf(missing, requestSize)) {
      const { embeddings } = yield* embedder.embedMany(Array.map(chunk, (key) => textOf.get(key)!)).pipe(
        retryRateLimited,
        Effect.catchTags({
          AiError: (error) => ProviderError.fromAiError(error, { role: "embedding", model: configured }) ?? error
        })
      )
      const rows = Array.zipWith(chunk, embeddings, (key, embedding) => ({
        model: model.id,
        digest: key,
        vector: pipe(embedding.vector, Vector.fromNumbers, Vector.normalize),
        used: now
      }))
      yield* db.insert(T.embeddings).values(rows).onConflictDoNothing()
      for (const row of rows) {
        vectors.set(row.digest, row.vector)
      }
    }
  }
  return Array.map(digests, (key) => vectors.get(key)!)
}, Database.attempt)

/** Deletes every embedding nothing has read for the retention period. */
export const expire = Effect.gen(function* () {
  const db = yield* Database.Database
  const now = yield* Clock.currentTimeMillis
  yield* db
    .delete(T.embeddings)
    .where(lt(T.embeddings.used, now - Duration.toMillis(retention)))
    .pipe(Database.attempt)
}).pipe(Effect.withSpan("Embeddings.expire"))
