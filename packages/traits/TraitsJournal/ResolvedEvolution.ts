import { Schema as S } from "effect"

import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { RevisionReason } from "../schema/RevisionReason.ts"
import * as Trait from "../Trait/index.ts"

export type ResolvedEvolution = typeof ResolvedEvolution.Type
export const ResolvedEvolution = S.Struct({
  before: S.Array(Trait.ResolvedTrait),
  after: S.Array(Trait.ResolvedTrait),
  reason: RevisionReason,
  gitHead: GitCommitHash.pipe(S.optionalKey)
})
