import * as Array from "effect/Array"
import * as Cache from "effect/Cache"
import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import * as Stream from "effect/Stream"

import { AssessmentStore } from "../../Assessment/index.ts"
import * as Database from "../../Database/index.ts"
import insertComparisons from "./insertComparisons.sql"
import insertDecisions from "./insertDecisions.sql"
import insertOverrides from "./insertOverrides.sql"
import pageComparisonsForCopy from "./pageComparisonsForCopy.sql"
import pageDecisionsForCopy from "./pageDecisionsForCopy.sql"
import pageOverridesForCopy from "./pageOverridesForCopy.sql"

/** Copy missing decisions, passes, dismissals and comparisons from source into the current database using local model IDs. Keep what is saved here already. Return the number of rows added. */
export const copySavedResults = Effect.fn("Local.copySavedResults")(function* (source: SqlClient.SqlClient) {
  // oxlint-disable-next-line custom/no-per-call-cache-construction -- Both streams reuse model IDs that belong to this copy's destination transaction.
  const models = yield* Cache.make({
    capacity: Infinity,
    lookup: (reference: { readonly provider: string; readonly model: string }) =>
      Database.run(Database.ensureModel, reference)
  })
  let added = 0
  const decisions = Database.pages((after) =>
    Database.run(pageDecisionsForCopy, { after }).pipe(Effect.provideService(SqlClient.SqlClient, source))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        yield* AssessmentStore.savePins(rows)
        const entries = yield* Effect.forEach(
          rows,
          Effect.fnUntraced(function* ({ provider, model, path, segment, criteria, ...row }) {
            const { id } = yield* Cache.get(models, { provider, model })
            return {
              path,
              segment,
              criteria,
              model: id,
              conformingProbability: row.conformingProbability,
              violatingProbability: row.violatingProbability,
              notApplicableProbability: row.notApplicableProbability
            }
          }),
          { concurrency: 1 }
        )
        const { length } = yield* Database.run(insertDecisions, { rows: entries })
        added += length
      })
    )
  )
  const overrides = Database.pages((after) =>
    Database.run(pageOverridesForCopy, { after }).pipe(Effect.provideService(SqlClient.SqlClient, source))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        yield* AssessmentStore.savePins(rows)
        const { length } = yield* Database.run(insertOverrides, {
          rows: Array.map(rows, ({ path, segment, criteria, reason }) => ({ path, segment, criteria, reason }))
        })
        added += length
      })
    )
  )
  const comparisons = Database.pages((after) =>
    Database.run(pageComparisonsForCopy, { after }).pipe(Effect.provideService(SqlClient.SqlClient, source))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const entries = yield* Effect.forEach(
          rows,
          Effect.fnUntraced(function* ({ provider, model, first, second, relation, probability, dismissed }) {
            const { id } = yield* Cache.get(models, { provider, model })
            return { model: id, first, second, relation, probability, dismissed }
          }),
          { concurrency: 1 }
        )
        if (Array.isArrayNonEmpty(entries)) {
          const { length } = yield* Database.run(insertComparisons, { rows: entries })
          added += length
        }
      })
    )
  )
  yield* decisions.pipe(Effect.andThen(overrides), Effect.andThen(comparisons), Database.transaction)
  return added
})
