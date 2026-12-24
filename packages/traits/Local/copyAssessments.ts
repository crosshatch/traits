import { Array, Context, Effect, FileSystem, Layer, Option, Path, Stream, Struct } from "effect"

import * as Database from "../Database/index.ts"
import { T } from "../Tables/index.ts"
import * as LocalDatabase from "./LocalDatabase.ts"

/** Merge the saved assessments of the database in another directory into the current one and give how many were added. Rows are matched by what they describe, never by ID, and an assessment the current database already holds is kept as it is. */
export const copyAssessments = Effect.fn("Local.copyAssessments")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const stat = yield* fs
    .lstat(path.join(directory, Database.filename))
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
  if (stat?.type !== "File") return 0
  const db = yield* Database.Database
  const source = yield* Layer.build(LocalDatabase.layerAt(directory)).pipe(Effect.map(Context.get(Database.Database)))
  const models = new Map<number, number>()
  let added = 0
  yield* Stream.paginate(0, (after) =>
    source.query.assessments
      .findMany({
        where: { id: { gt: after } },
        orderBy: { id: "asc" },
        limit: 500,
        with: { by: true, segments: { orderBy: { id: "asc" } } }
      })
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), ({ id }) => id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        for (const { by, segments, ...row } of rows) {
          if (!models.has(by.id)) {
            const [model] = yield* db
              .insert(T.models)
              .values(Struct.omit(by, ["id"]))
              .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: Struct.pick(by, ["model"]) })
              .returning({ id: T.models.id })
            if (model !== undefined) models.set(by.id, model.id)
          }
          const model = models.get(by.id)
          if (model === undefined) continue
          const [saved] = yield* db
            .insert(T.assessments)
            .values({ ...Struct.omit(row, ["id"]), model })
            .onConflictDoNothing()
            .returning({ id: T.assessments.id })
          if (saved === undefined) continue
          added++
          for (const chunk of Array.chunksOf(segments, 500)) {
            yield* db
              .insert(T.segments)
              .values(Array.map(chunk, (segment) => ({ ...Struct.omit(segment, ["id"]), assessment: saved.id })))
          }
        }
      })
    ),
    Database.transaction
  )
  return added
}, Effect.scoped)
