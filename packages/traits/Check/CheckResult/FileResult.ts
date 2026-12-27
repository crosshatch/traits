import { Record, Schema as S } from "effect"

import { Digest, WorkspacePath } from "../../schema/index.ts"
import { TraitResult } from "./TraitResult.ts"

export type FileResult = typeof FileResult.Type
export const FileResult = S.Struct({
  /** Omitted only when every path filter ruled the file out before it was read. */
  digest: Digest.Digest.pipe(S.optionalKey),
  /** The outcome for each selected trait, keyed by workspace-relative trait path. */
  traits: S.Record(WorkspacePath, TraitResult).check(S.isMinProperties(1))
}).check(
  S.makeFilter(
    ({ digest, traits }) => {
      const unread = Record.every(traits, (outcome) => outcome._tag === "Excluded" && outcome.by === "path")
      return unread === (digest === undefined) || "Only files excluded entirely by path must omit their digest."
    },
    {
      identifier: "FileResultDigest",
      title: "File result digest",
      description: "A file omits its digest exactly when every trait excluded it by path."
    }
  )
)
