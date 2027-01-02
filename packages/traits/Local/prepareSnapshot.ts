import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"

import * as Database from "../Database/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import { identicalFiles } from "../util/identicalFiles.ts"
import { copySavedResults } from "./copySavedResults/copySavedResults.ts"
import * as LocalDatabase from "./LocalDatabase.ts"

/** Capture the current results and return a function that saves any changes within this scope. */
export const prepareSnapshot = Effect.fnUntraced(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const db = yield* SqliteClient.SqliteClient
  const target = path.join(directory, Database.filename)
  yield* fs.makeDirectory(directory, { recursive: true })
  const source = path.dirname(db.config.filename)
  const [destination, live] = yield* Effect.all([fs.stat(directory), fs.stat(source)], { concurrency: "unbounded" })
  const inode = Option.getOrUndefined(live.ino)
  const sameDirectory =
    destination.dev === live.dev && inode !== undefined && inode !== 0n && Option.contains(destination.ino, inode)
  if (sameDirectory || (yield* fs.realPath(directory)) === (yield* fs.realPath(source))) {
    return yield* Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.LiveSnapshot.make({}) })
  }
  const stage = AtomicFile.staging(target).pipe(
    Effect.flatMap((staged) =>
      copySavedResults(db).pipe(
        Effect.provide(LocalDatabase.layerFromDirectory(staged, { backup: false })),
        Effect.map((count) => ({ file: path.join(staged, Database.filename), count }))
      )
    )
  )
  const before = yield* stage
  return Effect.fnUntraced(function* () {
    const after = yield* stage
    if (after.count > 0 && !(yield* identicalFiles(before.file, after.file))) {
      yield* fs.rename(after.file, target)
    }
  })
})
