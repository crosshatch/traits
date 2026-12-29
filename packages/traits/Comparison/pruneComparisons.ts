import { gt, inArray } from "drizzle-orm"
import { Array, Effect, Option, Stream } from "effect"

import { attempt, Database, findModel } from "../Database/index.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as Claim from "./Claim.ts"

/** How many saved comparisons no comparison of the traits in this checkout would read, and how many were kept. */
export interface PrunedComparisonCounts {
  readonly unreachable: number
  readonly kept: number
}

/** Deletes the saved comparisons of traits as they no longer are, or by a decision model other than the configured one. A dry run only counts. */
export const pruneComparisons = Effect.fn("Comparison.pruneComparisons")(function* ({
  dryRun
}: {
  readonly dryRun: boolean
}) {
  const db = yield* Database
  const { models } = yield* CurrentTraitsConfig
  const [claims, configured] = yield* Effect.all(
    [
      Trait.traits.pipe(Effect.flatMap(Effect.forEach(({ content }) => Claim.fromTrait(content), { concurrency: 16 }))),
      findModel(models.decision)
    ],
    { concurrency: "unbounded" }
  )
  const current = new Set<string>(Array.map(claims, ({ digest }) => digest))
  const counts = { unreachable: 0, kept: 0 }
  yield* Stream.paginate(0, (after) =>
    db
      .select()
      .from(T.comparisons)
      .where(gt(T.comparisons.id, after))
      .orderBy(T.comparisons.id)
      .limit(500)
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), ({ id }) => id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable = Array.flatMap(rows, ({ id, model, first, second }) =>
          model === configured?.id && current.has(first) && current.has(second) ? [] : [id]
        )
        counts.unreachable += unreachable.length
        counts.kept += rows.length - unreachable.length
        if (!dryRun && Array.isArrayNonEmpty(unreachable)) {
          yield* db.delete(T.comparisons).where(inArray(T.comparisons.id, unreachable))
        }
      })
    )
  )
  return counts satisfies PrunedComparisonCounts
}, attempt)
