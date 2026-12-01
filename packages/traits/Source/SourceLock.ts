import { Schema as S } from "effect"

import { GitCommitHash } from "../Git/GitCommitHash.ts"
import { GitRef } from "../Git/GitRef.ts"
import { GitUrl } from "../Git/GitUrl.ts"
import { SourceName } from "./SourceName.ts"

export type SourceLockEntry = typeof SourceLockEntry.Type
export const SourceLockEntry = S.Struct({
  url: GitUrl,
  ref: GitRef.pipe(S.optionalKey),
  commit: GitCommitHash
})

export type SourceLock = typeof SourceLock.Type
export const SourceLock = S.Struct({
  version: S.Literal(1),
  sources: S.Record(SourceName, SourceLockEntry)
})
