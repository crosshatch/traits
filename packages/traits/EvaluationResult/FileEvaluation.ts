import { Schema as S } from "effect"

import { TraitName } from "../Trait/index.ts"
import { Digest } from "../util/Digest.ts"
import { TraitEvaluation } from "./TraitEvaluation.ts"

export type FileEvaluation = typeof FileEvaluation.Type
export const FileEvaluation = S.Struct({
  /** Digest of the entire input file. */
  digest: Digest,
  /** The outcome for each selected trait, keyed by trait name. */
  traits: S.Record(TraitName, TraitEvaluation).check(S.isMinProperties(1))
})
