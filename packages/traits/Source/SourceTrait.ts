import { Schema as S } from "effect"

import { Trait } from "../Trait/Trait.ts"
import { TraitDigest } from "../Trait/TraitDigest.ts"
import { SourceName } from "./SourceName.ts"

export type SourceTrait = typeof SourceTrait.Type
export const SourceTrait = S.Struct({
  source: SourceName,
  digest: TraitDigest,
  trait: Trait
}).annotate({
  description: "A trait as one of the sources has it, with the digest of its content."
})
