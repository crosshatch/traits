import * as Array from "effect/Array"
import * as Bytes from "effect/Bytes"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"

/** Whether two regular files hold the same bytes. A missing file is identical to nothing. */
export const identicalFiles = Effect.fn("identicalFiles")(function* (first: string, second: string) {
  const fs = yield* FileSystem.FileSystem
  const stats = yield* Effect.forEach(
    [first, second],
    (file) => fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined)),
    { concurrency: "unbounded" }
  )
  if (Array.some(stats, (stat) => stat?.type !== "File")) {
    return false
  }
  const [left, right] = yield* Effect.all([fs.open(first), fs.open(second)], { concurrency: "unbounded" })
  while (true) {
    const [a, b] = yield* Effect.all(
      [
        left.readAlloc(64 * 1024).pipe(Effect.map(Option.getOrUndefined)),
        right.readAlloc(64 * 1024).pipe(Effect.map(Option.getOrUndefined))
      ],
      { concurrency: "unbounded" }
    )
    if (a === undefined) {
      return b === undefined
    }
    if (b === undefined || !Bytes.Equivalence(a, b)) {
      return false
    }
  }
}, Effect.scoped)
