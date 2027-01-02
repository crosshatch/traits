import * as Array from "effect/Array"
import * as Cache from "effect/Cache"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as SqlClient from "effect/sql/SqlClient"
import * as Stream from "effect/Stream"

import saveCriteria from "../Assessment/saveCriteria.sql"
import saveSegments from "../Assessment/saveSegments.sql"
import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import insertComparisons from "./insertComparisons.sql"
import insertDecisions from "./insertDecisions.sql"
import insertOverrides from "./insertOverrides.sql"
import pageComparisonsWithModels from "./pageComparisonsWithModels.sql"
import pageDecisionsWithPins from "./pageDecisionsWithPins.sql"
import pageOverridesWithPins from "./pageOverridesWithPins.sql"

const savePins = (
  rows: Array.NonEmptyReadonlyArray<{ readonly segment: string; readonly path: string; readonly criteria: string }>
) =>
  Effect.andThen(
    Database.run(saveSegments, { rows: Array.map(rows, ({ segment, path }) => ({ digest: segment, path })) }),
    Database.run(saveCriteria, { rows: Array.map(rows, ({ criteria }) => ({ digest: criteria })) })
  )

/** Copy missing decisions, passes, dismissals and comparisons from source into the current database using local model IDs. Keep what is saved here already. Return the number of rows added. */
export const copyAssessments = Effect.fn("Local.copyAssessments")(function* (source: SqlClient.SqlClient) {
  // oxlint-disable-next-line custom/no-per-call-cache-construction -- Both streams reuse model IDs that belong to this copy's destination transaction.
  const models = yield* Cache.make({
    capacity: Infinity,
    lookup: (reference: { readonly provider: string; readonly model: string }) => Database.run(saveModel, reference)
  })
  let added = 0
  const decisions = Stream.paginate(0, (after) =>
    Database.run(pageDecisionsWithPins, { after }).pipe(
      Effect.provideService(SqlClient.SqlClient, source),
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        if (!Array.isReadonlyArrayNonEmpty(rows)) {
          return
        }
        yield* savePins(rows)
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
  const overrides = Stream.paginate(0, (after) =>
    Database.run(pageOverridesWithPins, { after }).pipe(
      Effect.provideService(SqlClient.SqlClient, source),
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        if (!Array.isReadonlyArrayNonEmpty(rows)) {
          return
        }
        yield* savePins(rows)
        const { length } = yield* Database.run(insertOverrides, {
          rows: Array.map(rows, ({ path, segment, criteria, reason }) => ({ path, segment, criteria, reason }))
        })
        added += length
      })
    )
  )
  const comparisons = Stream.paginate(0, (after) =>
    Database.run(pageComparisonsWithModels, { after }).pipe(
      Effect.provideService(SqlClient.SqlClient, source),
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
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
