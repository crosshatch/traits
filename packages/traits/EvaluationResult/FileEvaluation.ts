import { Record, Schema as S } from "effect"

import { Digest } from "../schema/Digest.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitEvaluation } from "./TraitEvaluation.ts"

export type FileEvaluation = typeof FileEvaluation.Type
export const FileEvaluation = S.Struct({
  /** Omitted only when every path filter ruled the file out before it was read. */
  digest: Digest.pipe(S.optionalKey),
  /** The outcome for each selected trait, keyed by workspace-relative trait path. */
  traits: S.Record(WorkspacePath, TraitEvaluation).check(S.isMinProperties(1))
}).check(
  S.makeFilter(({ digest, traits }) => {
    const unread = Record.every(traits, (outcome) => outcome._tag === "Excluded" && outcome.by === "path")
    return unread === (digest === undefined) || "Only files excluded entirely by path must omit their digest."
  })
)
