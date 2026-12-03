import { Schema as S } from "effect"

import { Trait } from "../Trait/Trait.ts"

export type TraitWithMetadata = typeof TraitWithMetadata.Type
export const TraitWithMetadata = S.Struct({
  trait: Trait.annotateKey({ description: "The trait itself." })
  // TODO: origin
}).annotate({
  description: "A trait together with what the source knows about it."
})
