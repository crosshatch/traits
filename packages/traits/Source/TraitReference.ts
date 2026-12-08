import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"
import { SourceName } from "./SourceName.ts"

export type TraitReference = typeof TraitReference.Type
export const TraitReference = S.Struct({
  source: SourceName,
  name: TraitName
}).annotate({
  description:
    "A trait in one of the sources: the source's name, and the trait's name within it. Tells apart traits of the same name in different sources."
})
