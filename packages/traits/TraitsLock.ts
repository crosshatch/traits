import { Effect, FileSystem, Schema as S } from "effect"

import { Violation } from "./Evaluation/Violation.ts"
import { TraitPin } from "./TraitPin.ts"
import * as AtomicFile from "./util/AtomicFile.ts"
import { Digest } from "./util/Digest.ts"
import * as JsonString from "./util/JsonString.ts"

/** A completed evaluation. An empty object means the trait passed. */
export type TraitEvaluation = typeof TraitEvaluation.Type
export const TraitEvaluation = S.Struct({
  violations: S.Struct({ location: Violation.fields.location }).pipe(S.NonEmptyArray, S.optionalKey)
})

export type FileEvaluation = typeof FileEvaluation.Type
export const FileEvaluation = S.Struct({
  /** Digest of the entire input file. */
  digest: Digest,
  /** Completed evaluations keyed by workspace-relative trait path. */
  traits: S.Record(S.String, TraitEvaluation).check(S.isMinProperties(1))
})

export type TraitsLock = typeof TraitsLock.Type
export const TraitsLock = S.Struct({
  /** Pins keyed by workspace-relative trait path. */
  traits: S.Record(S.String, TraitPin),
  /** Only evaluated files, keyed by workspace-relative input path. */
  evaluations: S.Record(S.String, FileEvaluation)
})

const filename = "traits.lock"

export const read = Effect.fn("TraitsLock.read")(function* () {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(filename).pipe(
    Effect.flatMap(JsonString.decode(TraitsLock)),
    Effect.catchReason("PlatformError", "NotFound", () =>
      Effect.succeed(TraitsLock.make({ traits: {}, evaluations: {} }))
    )
  )
})

export const write = Effect.fn("TraitsLock.write")(function* (lock: TraitsLock) {
  const content = yield* JsonString.encode(TraitsLock)(lock)
  yield* AtomicFile.write(".", filename)(content)
})
