import { Schema as S } from "effect"

import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { RevisionReason } from "../schema/RevisionReason.ts"
import * as Trait from "../Trait/index.ts"

export type Evolution = typeof Evolution.Type
export const Evolution = S.Struct({
  before: S.Array(Trait.TraitPin),
  after: S.Array(Trait.TraitPin),
  reason: RevisionReason,
  timestamp: S.DateTimeUtcFromString,
  gitHead: GitCommitHash.pipe(S.optionalKey)
})
