import * as Array from "effect/Array"
import * as Cache from "effect/Cache"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Stream from "effect/Stream"

import insertSegments from "../Assessment/insertSegments.sql"
import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import baselineAssessment from "./baselineAssessment.sql"
import insertAssessment from "./insertAssessment.sql"
import insertComparisons from "./insertComparisons.sql"
import * as LocalDatabase from "./LocalDatabase.ts"
import pageAssessmentsWithSegments from "./pageAssessmentsWithSegments.sql"
import pageComparisonsWithModels from "./pageComparisonsWithModels.sql"

/** Copy missing assessments and comparisons using local model IDs. Keep local decisions and dismissals, but also apply incoming baseline passes. Return the number of new decisions. */
export const copyAssessments = Effect.fn("Local.copyAssessments")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const stat = yield* fs
    .lstat(path.join(directory, Database.filename))
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
  if (stat?.type !== "File") {
    return 0
  }
  const source = yield* Layer.build(LocalDatabase.layerFromDirectory(directory))
  // oxlint-disable-next-line custom/no-per-call-cache-construction -- Both streams reuse model IDs that belong to this copy's destination transaction.
  const models = yield* Cache.make({
    capacity: Infinity,
    lookup: (reference: { readonly provider: string; readonly model: string }) => Database.run(saveModel, reference)
  })
  let added = 0
  const assessments = Stream.paginate(0, (after) =>
    Database.run(pageAssessmentsWithSegments, { after }).pipe(
      Effect.provide(source),
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        for (const group of Array.isArrayNonEmpty(rows) ? Array.groupWith(rows, (a, b) => a.id === b.id) : []) {
          const [{ path, fileDigest, criteriaDigest, complete, baselined, provider, model }] = group
          const { id } = yield* Cache.get(models, { provider, model })
          const key = { path, model: id, fileDigest, criteriaDigest }
          const saved = yield* Database.run(insertAssessment, {
            ...key,
            complete: Number(complete),
            baselined: Number(baselined)
          })
          if (saved === null) {
            if (baselined) {
              yield* Database.run(baselineAssessment, key)
            }
            continue
          }
          added++
          const segments = Array.flatMap(
            group,
            ({ segment, conformingProbability, violatingProbability, notApplicableProbability, ...row }) =>
              segment === null ||
              conformingProbability === null ||
              violatingProbability === null ||
              notApplicableProbability === null
                ? []
                : [
                    {
                      assessment: saved.id,
                      startLine: row.startLine,
                      startColumn: row.startColumn,
                      endLine: row.endLine,
                      endColumn: row.endColumn,
                      conformingProbability,
                      violatingProbability,
                      notApplicableProbability,
                      dismissed: row.dismissed
                    }
                  ]
          )
          if (Array.isArrayNonEmpty(segments)) {
            yield* Database.run(insertSegments, { segments })
          }
        }
      })
    )
  )
  const comparisons = Stream.paginate(0, (after) =>
    Database.run(pageComparisonsWithModels, { after }).pipe(
      Effect.provide(source),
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
}, Effect.scoped)
