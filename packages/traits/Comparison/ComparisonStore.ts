import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import findModel from "../Database/findModel.sql"
import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import type { ModelReference } from "../Provider/index.ts"
import type { Reason } from "../schema/index.ts"
import * as DigestPair from "../util/DigestPair.ts"
import dismissComparisons from "./dismissComparisons.sql"
import lookupComparisons from "./lookupComparisons.sql"
import { Relation } from "./Relation.ts"
import upsertComparisons from "./upsertComparisons.sql"

/** What the decision model said of a pair of traits, and why a review dismissed it, when one did. */
export interface Answer {
  readonly relation: Relation
  readonly probability: number
  readonly dismissed?: string | null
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
  const row = yield* Database.run(findModel, model)
  if (row === null) {
    return saved
  }
  const rows = yield* Database.run(lookupComparisons, {
    model: row.id,
    pairs: Array.map(pairs, ([first, second]) => ({ first, second }))
  })
  for (const { first, second, relation, probability, dismissed } of rows) {
    saved.set(`${first}:${second}`, {
      relation: yield* S.decodeUnknownEffect(Relation)(relation).pipe(
        Effect.catchTags({ SchemaError: Database.invalidData })
      ),
      probability,
      dismissed
    })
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
  yield* Effect.gen(function* () {
    const { id } = yield* Database.run(saveModel, model)
    yield* Database.run(upsertComparisons, {
      model: id,
      rows: Array.map(comparisons, ({ pair, answer }) => ({ first: pair[0], second: pair[1], ...answer }))
    })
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
  yield* Effect.gen(function* () {
    const row = yield* Database.run(findModel, model)
    if (row === null) {
      return
    }
    const latest = new Map(Array.map(reviews, (review) => [DigestPair.key(review.pair), review] as const))
    yield* Database.run(dismissComparisons, {
      model: row.id,
      reviews: Array.map([...latest.values()], ({ pair, reason }) => ({ first: pair[0], second: pair[1], reason }))
    })
  }).pipe(Database.transaction)
})
