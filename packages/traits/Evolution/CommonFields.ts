import { Schema as S } from "effect"

import { Digest, WorkspaceDirectory } from "../schema/index.ts"

export const directory = WorkspaceDirectory.annotateKey({
  description:
    "The workspace-relative trait directory or . for the repository root. Required for standalone additions. Edits, renames and splits inherit their location unless a destination is specified."
})

export const digests = S.Struct({
  /** Digest stored in the journal. */
  expected: Digest.Digest,
  /** Digest computed from the stored content. */
  actual: Digest.Digest
})
