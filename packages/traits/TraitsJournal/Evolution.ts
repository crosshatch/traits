import { Schema as S } from "effect"

import { FilePin } from "../Input/FilePin.ts"
import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { RevisionReason } from "../schema/RevisionReason.ts"

export type Evolution = typeof Evolution.Type
export const Evolution = S.Struct({
  before: S.Array(FilePin),
  after: S.Array(FilePin),
  reason: RevisionReason,
  timestamp: S.DateTimeUtcFromString,
  gitHead: GitCommitHash.pipe(S.optionalKey)
})
