import * as Array from "effect/Array"
import * as Cache from "effect/Cache"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as SqlClient from "effect/sql/SqlClient"
import * as Stream from "effect/Stream"

import insertSegments from "../Assessment/insertSegments.sql"
import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import baselineAssessments from "./baselineAssessments.sql"
import insertAssessments from "./insertAssessments.sql"
import insertComparisons from "./insertComparisons.sql"
import pageAssessmentsWithSegments from "./pageAssessmentsWithSegments.sql"
import pageComparisonsWithModels from "./pageComparisonsWithModels.sql"

const assessmentKey = (row: {
  readonly path: string
  readonly model: number
  readonly fileDigest: string
  readonly criteriaDigest: string
}) => `${row.model}\0${row.fileDigest}\0${row.criteriaDigest}\0${row.path}`

/** Copy missing assessments and comparisons from source into the current database using local model IDs. Keep local decisions and dismissals, but also apply incoming baseline passes. Return the number of new decisions. */
export const copyAssessments = Effect.fn("Local.copyAssessments")(function* (source: SqlClient.SqlClient) {
  // oxlint-disable-next-line custom/no-per-call-cache-construction -- Both streams reuse model IDs that belong to this copy's destination transaction.
  const models = yield* Cache.make({
    capacity: Infinity,
    lookup: (reference: { readonly provider: string; readonly model: string }) => Database.run(saveModel, reference)
  })
  let added = 0
  const assessments = Stream.paginate(0, (after) =>
    Database.run(pageAssessmentsWithSegments, { after }).pipe(
      Effect.provideService(SqlClient.SqlClient, source),
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const groups = Array.isArrayNonEmpty(rows) ? Array.groupWith(rows, (a, b) => a.id === b.id) : []
        const incoming = yield* Effect.forEach(
          groups,
          Effect.fnUntraced(function* (group) {
            const [{ path, fileDigest, criteriaDigest, complete, baselined, provider, model }] = group
            const { id } = yield* Cache.get(models, { provider, model })
            return { group, row: { path, model: id, fileDigest, criteriaDigest, complete, baselined } }
          }),
          { concurrency: 1 }
        )
        if (!Array.isArrayNonEmpty(incoming)) {
          return
        }
        const inserted = yield* Database.run(insertAssessments, { rows: Array.map(incoming, ({ row }) => row) })
        const saved = new Map(Array.map(inserted, (row) => [assessmentKey(row), row.id] as const))
        added += inserted.length
        const baselined = Array.filter(incoming, ({ row }) => row.baselined && !saved.has(assessmentKey(row)))
        if (Array.isArrayNonEmpty(baselined)) {
          yield* Database.run(baselineAssessments, {
            rows: Array.map(baselined, ({ row: { path, model, fileDigest, criteriaDigest } }) => ({
              path,
              model,
              fileDigest,
              criteriaDigest
            }))
          })
        }
        const segments = Array.flatMap(incoming, ({ group, row }) => {
          const assessment = saved.get(assessmentKey(row))
          return assessment === undefined
            ? []
            : Array.flatMap(
                group,
                ({ segment, conformingProbability, violatingProbability, notApplicableProbability, ...columns }) =>
                  segment === null ||
                  conformingProbability === null ||
                  violatingProbability === null ||
                  notApplicableProbability === null
                    ? []
                    : [
                        {
                          assessment,
                          startLine: columns.startLine,
                          startColumn: columns.startColumn,
                          endLine: columns.endLine,
                          endColumn: columns.endColumn,
                          conformingProbability,
                          violatingProbability,
                          notApplicableProbability,
                          dismissed: columns.dismissed
                        }
                      ]
              )
        })
        if (Array.isArrayNonEmpty(segments)) {
          yield* Database.run(insertSegments, { segments })
        }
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
  yield* assessments.pipe(Effect.andThen(comparisons), Database.transaction)
  return added
})
