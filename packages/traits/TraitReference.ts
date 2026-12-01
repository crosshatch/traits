import { Schema as S } from "effect"

import { SourceName } from "./Source/SourceName.ts"
import { TraitName } from "./Trait/TraitName.ts"

export type TraitReference = typeof TraitReference.Type
export const TraitReference = S.Struct({
  source: SourceName.annotateKey({ description: "The source the trait is in, by the name the profile gives it." }),
  name: TraitName
}).annotate({
  description:
    "A trait in one of a profile's sources: the source's name, and the trait's name within it. It tells apart traits of the same name in different sources. It holds only within the profile whose declarations give the source that name, and says nothing of the trait's content: a trait as it stood is given by its name and digest."
})
