import { and, eq, inArray, lt } from "drizzle-orm"
import { Array, Clock, Duration, Effect } from "effect"
import { EmbeddingModel } from "effect/ai"
import { Digest } from "effect/crypto"

import { AllowanceStore } from "../../Allowance/index.ts"
import * as Database from "../../Database/index.ts"
import { ProviderError, retryRateLimited } from "../../Provider/index.ts"
import { CurrentTraitsConfig } from "../../TraitsConfig/index.ts"
import { EmbeddingUnconfiguredError } from "./EmbeddingUnconfiguredError.ts"
import { embeddings } from "./Tables/embeddings.ts"
import * as Vector from "./Vector.ts"

/** How long an embedding nothing has read is kept. */
export const retention = Duration.days(30)

const refreshAfter = Duration.toMillis(Duration.days(1))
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
  const config = yield* CurrentTraitsConfig
  const configured = config.models.embedding
  if (configured === undefined) {
    return yield* EmbeddingUnconfiguredError.make({})
  }
  if (Array.isReadonlyArrayEmpty(texts)) {
    return Array.empty<Vector.Vector>()
  }
  const db = yield* Database.Database
  const digests = yield* Effect.forEach(texts, digest, { concurrency: "unbounded" })
  const textOf = new Map(Array.zip(digests, texts))
  const saved = yield* Database.findModel(configured).pipe(Database.attempt)
  const now = yield* Clock.currentTimeMillis
  const vectors = new Map<string, Vector.Vector>()
  const stale: Array<number> = []
  if (saved !== undefined) {
    for (const chunk of Array.chunksOf([...textOf.keys()], lookupSize)) {
      const rows = yield* db
        .select({
          id: embeddings.id,
          digest: embeddings.digest,
          vector: embeddings.vector,
          used: embeddings.used
        })
        .from(embeddings)
        .where(and(eq(embeddings.model, saved.id), inArray(embeddings.digest, chunk)))
        .pipe(Database.attempt)
      for (const row of rows) {
        vectors.set(row.digest, row.vector)
        if (row.used < now - refreshAfter) {
          stale.push(row.id)
        }
      }
    }
  }
  for (const chunk of Array.chunksOf(stale, lookupSize)) {
    yield* db.update(embeddings).set({ used: now }).where(inArray(embeddings.id, chunk)).pipe(Database.attempt)
  }
  const missing = Array.filter([...textOf.keys()], (key) => !vectors.has(key))
  if (Array.isArrayNonEmpty(missing)) {
    yield* AllowanceStore.assertAvailable
    const model = saved ?? (yield* Database.saveModel(configured).pipe(Database.attempt))
    if (model === undefined) {
      return yield* Effect.die("The embedding model was not saved")
    }
    const embedder = yield* EmbeddingModel.EmbeddingModel
    for (const chunk of Array.chunksOf(missing, requestSize)) {
      const { embeddings: embedded } = yield* embedder.embedMany(Array.map(chunk, (key) => textOf.get(key)!)).pipe(
        retryRateLimited,
        Effect.catchTags({
          AiError: (error) => ProviderError.fromAiError(error, { role: "embedding", model: configured }) ?? error
        })
      )
      const rows = Array.zipWith(chunk, embedded, (key, { vector }) => ({
        model: model.id,
        digest: key,
        vector: Vector.normalize(Vector.fromNumbers(vector)),
        used: now
      }))
      yield* db.insert(embeddings).values(rows).onConflictDoNothing().pipe(Database.attempt)
      for (const row of rows) {
        vectors.set(row.digest, row.vector)
      }
    }
  }
  return Array.map(digests, (key) => vectors.get(key)!)
})

/** Deletes every embedding nothing has read for the retention period. */
export const expire = Effect.gen(function* () {
  const db = yield* Database.Database
  const now = yield* Clock.currentTimeMillis
  yield* db
    .delete(embeddings)
    .where(lt(embeddings.used, now - Duration.toMillis(retention)))
    .pipe(Database.attempt)
}).pipe(Effect.withSpan("Embeddings.expire"))
