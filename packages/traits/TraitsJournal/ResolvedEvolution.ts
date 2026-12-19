import { Schema as S } from "effect"

import { Input } from "../Input/Input.ts"
import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { RevisionReason } from "../schema/RevisionReason.ts"

export type ResolvedEvolution = typeof ResolvedEvolution.Type
export const ResolvedEvolution = S.Struct({
  before: S.Array(Input),
  after: S.Array(Input),
  reason: RevisionReason,
  gitHead: GitCommitHash.pipe(S.optionalKey)
})
