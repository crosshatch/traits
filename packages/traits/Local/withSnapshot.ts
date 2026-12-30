import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import * as Database from "../Database/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import { identicalFiles } from "../util/identicalFiles.ts"
import { copyAssessments } from "./copyAssessments.ts"
import * as LocalDatabase from "./LocalDatabase.ts"

/** Runs the operation, then saves the decisions of the current database as a database of their own in the directory when the operation added or changed any. They are saved even when the operation fails, since a run that reports suspicions or stops early can still produce reusable decisions. */
export const withSnapshot = Effect.fnUntraced(function* <A, E, R>(
  operation: Effect.Effect<A, E, R>,
  directory: string
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const db = yield* Database.Database
  const target = path.join(directory, Database.filename)
  yield* fs.makeDirectory(directory, { recursive: true })
  const stage = AtomicFile.staging(target).pipe(
    Effect.flatMap((staged) =>
      copyAssessments(path.dirname(db.$client.config.filename)).pipe(
        Effect.provide(LocalDatabase.layerFromDirectory(staged)),
        Effect.map((count) => ({ file: path.join(staged, Database.filename), count }))
      )
    )
  )
  const before = yield* stage
  const exit = yield* Effect.exit(operation)
  const after = yield* stage
  if (after.count > 0 && !(yield* identicalFiles(before.file, after.file))) {
    yield* fs.rename(after.file, target)
  }
  return yield* exit
}, Effect.scoped)
