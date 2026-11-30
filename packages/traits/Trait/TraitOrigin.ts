import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { TraitName } from "./TraitName.ts"

export type TraitOrigin = typeof TraitOrigin.Type
export const TraitOrigin = S.Struct({
  from: S.NonEmptyArray(TraitName)
    .annotateKey({
      description:
        "The traits this one took scope from, by the names they had just before this origin was recorded; omitted for a trait that came from no other. A trait named here that has since been removed or renamed is found in the source's history."
    })
    .pipe(S.optionalKey),
  note: S.String.check(isNonBlankPattern, S.isMaxLength(2_000))
    .annotateKey({
      description:
        "Why the trait was introduced, such as the feedback that prompted it or why another trait was divided."
    })
    .pipe(S.optionalKey)
})
  .check(
    S.makeFilter(({ from, note }) => from !== undefined || note !== undefined, {
      message: "Expected an origin that says what the trait came from, why it was introduced, or both."
    })
  )
  .annotate({
    description:
      "Where a trait came from when it was introduced, which the history of its own file cannot show. What became of a trait after that is in the source's history."
  })

export type TraitOrigins = typeof TraitOrigins.Type
export const TraitOrigins = S.Record(TraitName, TraitOrigin).annotate({
  description:
    "The origins of a source's traits, by name, as kept in traits/origins.yml. It covers only the traits the source has now: an origin is removed along with its trait, and a trait with none has no recorded origin."
})
