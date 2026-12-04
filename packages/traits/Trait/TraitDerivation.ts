import { Schema as S } from "effect"

import { TraitName } from "./TraitName.ts"
import { TraitReason } from "./TraitReason.ts"

export type TraitDerivation = typeof TraitDerivation.Type
export const TraitDerivation = S.Struct({
  from: S.NonEmptyArray(TraitName).annotateKey({
    description: "The traits this one was derived from, by name, as they stood when it was."
  }),
  because: TraitReason.annotateKey({
    description: "Why the trait was derived from them, and what it took from each."
  })
}).annotate({
  description: "Where a trait came from: the traits it was derived from, and why."
})
