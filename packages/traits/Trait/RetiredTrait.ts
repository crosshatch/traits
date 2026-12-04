import { Struct } from "effect"

import { Reason } from "../util/Reason.ts"
import { TraitFrontmatter, Trait } from "./Trait.ts"

const assignRetired = Struct.assign({
  retired: Reason.annotateKey({ description: "Why the trait was retired." })
})

export type RetiredTraitFrontmatter = typeof RetiredTraitFrontmatter.Type
export const RetiredTraitFrontmatter = TraitFrontmatter.mapFields(assignRetired)

export type RetiredTrait = typeof RetiredTrait.Type
export const RetiredTrait = Trait.mapFields(assignRetired).annotate({
  description:
    "A trait that is no longer in force, as it last stood, with why it was retired. Kept in the retired directory so its history stays readable and its name stays reserved."
})
