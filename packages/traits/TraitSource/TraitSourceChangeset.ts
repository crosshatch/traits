import { Schema as S, Tuple } from "effect"

import { Trait } from "../Trait/Trait.ts"
import { TraitName } from "../Trait/TraitName.ts"
import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

const removes = S.NonEmptyArray(TraitName).annotateKey({
  description: "The traits to remove, by name. None when omitted."
})

const adds = S.NonEmptyArray(Trait).annotateKey({
  description: "The traits to add. None when omitted."
})

export type TraitSourceChangeset = typeof TraitSourceChangeset.Type
export const TraitSourceChangeset = S.Union([
  S.Struct({
    removes: removes.pipe(S.optionalKey),
    adds
  }),
  S.Struct({
    removes,
    adds: adds.pipe(S.optionalKey)
  })
])
  .mapMembers(
    Tuple.map(
      S.fieldsAssign({
        note: S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).annotateKey({
          description: "What the changeset does and why."
        }),
        date: S.DateTimeUtcFromString.annotateKey({
          description: "When the changeset was made, as a UTC date-time string."
        })
      })
    )
  )
  .annotate({
    description:
      "A set of changes to a trait source, applied together: traits to remove and traits to add, at least one of the two, with a note and a date."
  })
