import { Schema as S } from "effect"

import { Trait } from "../Trait/Trait.ts"
import { TraitGenesis } from "./TraitGenesis.ts"

export type TraitSourceEntry = typeof TraitSourceEntry.Type
export const TraitSourceEntry = S.Struct({
  trait: Trait,
  genesis: TraitGenesis.annotateKey({
    description:
      "How the trait came to be, recorded when it was introduced; omitted when none was recorded. In a write it is taken only for a trait the source does not have yet."
  }).pipe(S.optionalKey)
}).annotate({ description: "A trait as a source holds it: the trait, and its genesis when one is recorded." })
