import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { Trait } from "./Trait.ts"
import { TraitName } from "./TraitName.ts"
import { TraitOrigin } from "./TraitOrigin.ts"

export type TraitDelta = typeof TraitDelta.Type
export const TraitDelta = S.Struct({
  removes: S.Array(TraitName).annotateKey({
    description: "The traits to remove, by name, along with their origins."
  }),
  writes: S.Array(
    S.Struct({
      trait: Trait,
      origin: TraitOrigin.annotateKey({
        description:
          "Where the trait came from, to record with it when the source does not have a trait of its name yet; omitted when that is not recorded, and for a change to a trait the source already has."
      }).pipe(S.optionalKey)
    })
  ).annotateKey({
    description: "The traits to add, or to put in place of the ones that have their names."
  }),
  message: S.String.check(isNonBlankPattern)
    .annotateKey({ description: "What the change does and why, which becomes its commit message." })
    .pipe(S.optionalKey)
})
  .check(
    S.makeFilter(({ removes, writes }) => removes.length > 0 || writes.length > 0, {
      message: "Expected a delta that removes or writes at least one trait."
    })
  )
  .annotate({
    description:
      "A change to a source's traits that has yet to be made, as a whole: an addition writes one trait, a deletion removes one, and a rename, a split, a merge, or a decomposition removes some and writes others, each written trait saying which it took scope from. Once made, it is a commit, and nothing more of it is kept."
  })
