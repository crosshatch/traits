import { Schema as S } from "effect"

import { Digest, WorkspacePath } from "../../schema/index.ts"
import { TraitResult } from "./TraitResult.ts"

export type FileRead = typeof FileRead.Type
export const FileRead = S.TaggedUnion({
  /** The file was read, so its outcomes are tied to the digest of the version checked. */
  Read: { digest: Digest.Digest },
  /** Every path filter ruled the file out before it was read. */
  Unread: {}
})

export type FileResult = typeof FileResult.Type
export const FileResult = S.Struct({
  read: FileRead,
  /** The outcome for each selected trait, keyed by workspace-relative trait path. */
  traits: S.Record(WorkspacePath, TraitResult).check(S.isMinProperties(1))
})
