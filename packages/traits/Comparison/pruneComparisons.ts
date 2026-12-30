import { gt, inArray } from "drizzle-orm"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Stream from "effect/Stream"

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
export const pruneComparisons = Effect.fn("Comparison.pruneComparisons")(function* (options: {
  readonly dryRun: boolean
}) {
  const db = yield* Database
  const { models } = yield* CurrentTraitsConfig
  const [claims, configured] = yield* Effect.all(
    [
      Trait.traits.pipe(Effect.flatMap(Effect.forEach((trait) => Claim.fromTrait(trait.content), { concurrency: 16 }))),
      findModel(models.decision)
    ],
    { concurrency: "unbounded" }
  )
  const current = new Set<string>(Array.map(claims, (claim) => claim.digest))
  const counts = { unreachable: 0, kept: 0 }
  yield* Stream.paginate(0, (after) =>
    db
      .select()
      .from(T.comparisons)
      .where(gt(T.comparisons.id, after))
      .orderBy(T.comparisons.id)
      .limit(500)
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable = Array.flatMap(rows, (row) =>
          row.model === configured?.id && current.has(row.first) && current.has(row.second) ? [] : [row.id]
        )
        counts.unreachable += unreachable.length
        counts.kept += rows.length - unreachable.length
        if (!options.dryRun && Array.isArrayNonEmpty(unreachable)) {
          yield* db.delete(T.comparisons).where(inArray(T.comparisons.id, unreachable))
        }
      })
    )
  )
  return counts satisfies PrunedComparisonCounts
}, attempt)
