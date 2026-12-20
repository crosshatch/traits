import { Schema as S, Struct } from "effect"

import { FilePin } from "../Input/FilePin.ts"
import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { RevisionReason } from "../schema/RevisionReason.ts"

export type Evolution<T> = ReturnType<typeof Evolution<S.Schema<T>>>["Type"]
export const Evolution = <T extends S.Top>(file: T) =>
  S.Struct({
    before: S.Array(file),
    after: S.Array(file),
    reason: RevisionReason,
    gitHead: GitCommitHash.pipe(S.optionalKey)
  })

export type RecordedEvolution = typeof RecordedEvolution.Type
export const RecordedEvolution = Evolution(FilePin).mapFields(Struct.assign({ timestamp: S.DateTimeUtcFromString }))
