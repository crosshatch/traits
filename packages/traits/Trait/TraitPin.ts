import { Schema as S } from "effect"

import { Digest } from "../util/Digest.ts"
import { TraitName } from "./Trait.ts"

export type TraitPin = typeof TraitPin.Type
export const TraitPin = S.Struct({
  name: TraitName,
  digest: Digest
}).annotate({
  description: "A specific version of a trait, identified by its name and the digest of its content."
})
