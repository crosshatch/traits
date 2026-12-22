import { Schema as S, Struct } from "effect"

import { FilePin, GitCommitHash, Reason } from "../schema/index.ts"

export type Evolution<T> = ReturnType<typeof Evolution<S.Schema<T>>>["Type"]
export const Evolution = <T extends S.Top>(file: T) =>
  S.Struct({
    before: S.Array(file),
    after: S.Array(file),
    reason: Reason,
    gitHead: GitCommitHash.pipe(S.optionalKey)
  })

export type RecordedEvolution = typeof RecordedEvolution.Type
export const RecordedEvolution = Evolution(FilePin.FilePin).mapFields(
  Struct.assign({ timestamp: S.DateTimeUtcFromString })
)
