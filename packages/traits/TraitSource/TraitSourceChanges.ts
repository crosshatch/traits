import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"

export type TraitSourceChanges = typeof TraitSourceChanges.Type
export const TraitSourceChanges = S.Struct({
  added: S.Array(TraitName).annotateKey({ description: "The traits the later revision has that the earlier did not." }),
  changed: S.Array(TraitName).annotateKey({ description: "The traits both revisions have, whose content differs." }),
  removed: S.Array(TraitName).annotateKey({
    description: "The traits the earlier revision had that the later does not."
  })
}).annotate({
  description:
    "What differs between two revisions of a source's traits, by name. A rename is a removal and an addition, which the added trait's genesis ties together."
})
