import { and, eq, sql } from "drizzle-orm"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import * as Database from "../Database/index.ts"
import type { ModelReference } from "../Provider/index.ts"
import type { Reason } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as DigestPair from "../util/DigestPair.ts"
import * as SqlUtil from "../util/SqlUtil.ts"
import type { Relation } from "./Relation.ts"

/** What the decision model said of a pair of traits, and why a review dismissed it, when one did. */
export interface Answer {
  readonly relation: Relation
  readonly probability: T.comparisons["$inferSelect"]["probability"]
  readonly dismissed?: T.comparisons["$inferSelect"]["dismissed"]
}

/** What the model has already said of each pair, by the pair's key. */
export const lookup = Effect.fn("ComparisonStore.lookup")(function* ({
  model,
  pairs
}: {
  readonly model: ModelReference
  readonly pairs: ReadonlyArray<DigestPair.DigestPair>
}) {
  const saved = new Map<string, Answer>()
  if (Array.isReadonlyArrayEmpty(pairs)) {
    return saved
  }
  const db = yield* Database.Database
  const row = yield* Database.findModel(model).pipe(Database.attempt)
  if (row === undefined) {
    return saved
  }
  for (const chunk of Array.chunksOf(pairs, 400)) {
    const rows = yield* db
      .select()
      .from(T.comparisons)
      .where(and(eq(T.comparisons.model, row.id), sql`(${T.comparisons.first}, ${T.comparisons.second}) IN ${chunk}`))
      .pipe(Database.attempt)
    for (const { first, second, relation, probability, dismissed } of rows) {
      saved.set(`${first}:${second}`, { relation, probability, dismissed })
    }
  }
  return saved
})

/** Saves what the model said of each pair, replacing what it said before. */
export const record = Effect.fn("ComparisonStore.record")(function* (
  model: ModelReference,
  comparisons: ReadonlyArray<{ readonly pair: DigestPair.DigestPair; readonly answer: Answer }>
) {
  if (!Array.isReadonlyArrayNonEmpty(comparisons)) {
    return
  }
  const db = yield* Database.Database
  yield* Effect.gen(function* () {
    const row = yield* Database.saveModel(model)
    if (row === undefined) {
      return
    }
    for (const chunk of Array.chunksOf(comparisons, 400)) {
      yield* db
        .insert(T.comparisons)
        .values(Array.map(chunk, ({ pair, answer }) => ({ model: row.id, first: pair[0], second: pair[1], ...answer })))
        .onConflictDoUpdate({
          target: [T.comparisons.model, T.comparisons.first, T.comparisons.second],
          set: {
            relation: SqlUtil.excluded(T.comparisons.relation),
            probability: SqlUtil.excluded(T.comparisons.probability),
            dismissed: sql`coalesce(${SqlUtil.excluded(T.comparisons.dismissed)}, ${T.comparisons.dismissed})`
          }
        })
    }
  }).pipe(Database.transaction)
})

/** Keep the model's answer for inspection when a review finds the pair compatible. */
export const dismiss = Effect.fn("ComparisonStore.dismiss")(function* (
  model: ModelReference,
  reviews: ReadonlyArray<{ readonly pair: DigestPair.DigestPair; readonly reason: Reason }>
) {
  if (Array.isReadonlyArrayEmpty(reviews)) {
    return
  }
  const db = yield* Database.Database
  yield* Effect.gen(function* () {
    const row = yield* Database.findModel(model)
    if (row === undefined) {
      return
    }
    const pair = sql`(${T.comparisons.first}, ${T.comparisons.second})`
    const latest = new Map(Array.map(reviews, (review) => [DigestPair.key(review.pair), review] as const))
    for (const chunk of Array.chunksOf([...latest.values()], 400)) {
      const reasons = Array.map(chunk, (review) => sql`WHEN ${pair} = ${review.pair} THEN ${review.reason}`)
      yield* db
        .update(T.comparisons)
        .set({ dismissed: sql`CASE ${sql.join(reasons, sql` `)} END` })
        .where(and(eq(T.comparisons.model, row.id), sql`${pair} IN ${Array.map(chunk, (review) => review.pair)}`))
    }
  }).pipe(Database.transaction)
})
