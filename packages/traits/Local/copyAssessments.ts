import { and, eq } from "drizzle-orm"
import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Stream from "effect/Stream"

import * as Database from "../Database/index.ts"
import type { ModelReference } from "../Provider/index.ts"
import { T } from "../Tables/index.ts"
import * as LocalDatabase from "./LocalDatabase.ts"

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
  const db = yield* Database.Database
  const source = yield* Layer.build(LocalDatabase.layerFromDirectory(directory)).pipe(
    Effect.map(Context.get(Database.Database))
  )
  const models = new Map<number, number>()
  const resolveModel = Effect.fnUntraced(function* (id: number, by: ModelReference) {
    if (!models.has(id)) {
      const model = yield* Database.saveModel(by)
      if (model !== undefined) {
        models.set(id, model.id)
      }
    }
    return models.get(id)
  })
  let added = 0
  const assessments = Stream.paginate(0, (after) =>
    source.query.assessments
      .findMany({
        where: { id: { gt: after } },
        orderBy: { id: "asc" },
        limit: 500,
        with: { by: { columns: { id: false } }, segments: { columns: { id: false }, orderBy: { id: "asc" } } }
      })
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        for (const { id: _, by, segments, ...row } of rows) {
          const model = yield* resolveModel(row.model, by)
          if (model === undefined) {
            continue
          }
          const [saved] = yield* db
            .insert(T.assessments)
            .values({ ...row, model })
            .onConflictDoNothing()
            .returning({ id: T.assessments.id })
          if (saved === undefined) {
            if (row.baselined) {
              yield* db
                .update(T.assessments)
                .set({ baselined: true })
                .where(
                  and(
                    eq(T.assessments.path, row.path),
                    eq(T.assessments.model, model),
                    eq(T.assessments.fileDigest, row.fileDigest),
                    eq(T.assessments.criteriaDigest, row.criteriaDigest)
                  )
                )
            }
            continue
          }
          added++
          for (const chunk of Array.chunksOf(segments, 500)) {
            yield* db.insert(T.segments).values(Array.map(chunk, (segment) => ({ ...segment, assessment: saved.id })))
          }
        }
      })
    )
  )
  const comparisons = Stream.paginate(0, (after) =>
    source.query.comparisons
      .findMany({
        where: { id: { gt: after } },
        orderBy: { id: "asc" },
        limit: 500,
        with: { by: { columns: { id: false } } }
      })
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const remapped = yield* Effect.forEach(
          rows,
          Effect.fnUntraced(function* (comparison) {
            const { id: _, by, ...row } = comparison
            const model = yield* resolveModel(row.model, by)
            return model === undefined ? undefined : { ...row, model }
          }),
          { concurrency: 1 }
        )
        const entries = Array.flatMap(remapped, Array.fromNullishOr)
        if (Array.isArrayNonEmpty(entries)) {
          const { length } = yield* db
            .insert(T.comparisons)
            .values(entries)
            .onConflictDoNothing()
            .returning({ id: T.comparisons.id })
          added += length
        }
      })
    )
  )
  yield* assessments.pipe(Effect.andThen(comparisons), Database.transaction)
  return added
}, Effect.scoped)
