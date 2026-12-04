import { Array, Schema as S, Tuple } from "effect"

import { TraitFrontmatter } from "./Trait/Trait.ts"
import { TraitName } from "./Trait/TraitName.ts"
import { TraitReason } from "./Trait/TraitReason.ts"
import { isNonBlankPattern } from "./util/checks/isNonBlankPattern.ts"

const retires = S.NonEmptyArray(
  S.Struct({
    name: TraitName,
    because: TraitReason.annotateKey({ description: "Why the trait is retired." })
  })
).annotateKey({
  description:
    "The traits to retire, each with why. A retired trait is kept as it last stood, and its name stays reserved. None when omitted."
})

const adds = S.NonEmptyArray(TraitFrontmatter).annotateKey({
  description:
    "The traits to add or revise, each in full. A trait derived from others names them, and why, in its derived; a revised trait says why in its revision, in place of the reason for its last one. None when omitted."
})

export type TraitProposal = typeof TraitProposal.Type
export const TraitProposal = S.Union([
  S.Struct({
    retires: retires.pipe(S.optionalKey),
    adds
  }),
  S.Struct({
    retires,
    adds: adds.pipe(S.optionalKey)
  })
])
  .mapMembers(
    Tuple.map(
      S.fieldsAssign({
        note: S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).annotateKey({
          description: "A summary of the change for whoever reviews it. The reasons kept with the traits say why."
        })
      })
    )
  )
  .check(
    S.makeFilter(
      (proposal) => {
        const added = new Set(Array.map(proposal.adds ?? [], (trait) => trait.name))
        return Array.every(proposal.retires ?? [], (retire) => !added.has(retire.name))
      },
      {
        message:
          "Expected no trait to be both retired and added: a different trait takes a new name, and the same trait is revised by adding it alone."
      }
    )
  )
  .annotate({
    description:
      "A change to the traits, proposed by an agent: traits to retire and traits to add or revise, at least one of the two, with a summary."
  })
