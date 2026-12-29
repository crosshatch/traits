import { Schema as S } from "effect"

import { Digest, WorkspacePath } from "../../schema/index.ts"
import { TraitResult } from "./TraitResult.ts"

/** Whether a file was read for a check, and at which version. */
export type FileRead = typeof FileRead.Type
export const FileRead = S.TaggedUnion({
  /** The file was read, so its outcomes are tied to the digest of the version checked. */
  Read: { digest: Digest.Digest },
  /** Every path filter ruled the file out before it was read. */
  Unread: {},
  /** The file holds more bytes than the limit and the oversized setting does not cover it, so it was not read. */
  Oversized: { bytes: S.Int.check(S.isGreaterThan(0)), limit: S.Int.check(S.isGreaterThan(0)) }
})

/** One file's outcome for each trait selected for it. */
export type FileResult = typeof FileResult.Type
export const FileResult = S.Struct({
  read: FileRead,
  /** The outcome for each selected trait, keyed by workspace-relative trait path. */
  traits: S.Record(WorkspacePath, TraitResult)
    .check(S.isMinProperties(1))
    .annotateKey({ description: "The outcome for each selected trait, keyed by workspace-relative trait path." })
})
