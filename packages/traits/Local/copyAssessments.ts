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
import { T } from "../Tables/index.ts"
import * as LocalDatabase from "./LocalDatabase.ts"

/** Merge the saved assessments of the database in another directory into the current one and give how many were added. Rows are matched by what they describe, never by ID, and an assessment the current database already holds is kept as it is, apart from joining the baseline when it is in the other database's. */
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
  let added = 0
  yield* Stream.paginate(0, (after) =>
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
          if (!models.has(row.model)) {
            const [model] = yield* db
              .insert(T.models)
              .values(by)
              .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: by })
              .returning({ id: T.models.id })
            if (model !== undefined) {
              models.set(row.model, model.id)
            }
          }
          const model = models.get(row.model)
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
    ),
    Database.transaction
  )
  return added
}, Effect.scoped)
