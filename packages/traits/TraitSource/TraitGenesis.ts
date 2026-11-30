import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"
import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

const from = S.NonEmptyArray(TraitName).annotateKey({
  description:
    "The traits this one took scope from, by the names they had just before this genesis was recorded; omitted for a trait that came from no other. A trait named here that has since been removed or renamed is found in the source's history."
})

const note = S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).annotateKey({
  description: "Why the trait was introduced, such as the feedback that prompted it or why another trait was divided."
})

export type TraitGenesis = typeof TraitGenesis.Type
export const TraitGenesis = S.Union([
  S.Struct({
    from: from.pipe(S.optionalKey),
    note
  }),
  S.Struct({
    from,
    note: note.pipe(S.optionalKey)
  })
]).annotate({
  description:
    "Where a trait came from when it was introduced, which the history of its own file cannot show. What became of a trait after that is in the source's history."
})

export type TraitGeneses = typeof TraitGeneses.Type
export const TraitGeneses = S.Record(TraitName, TraitGenesis).annotate({
  description:
    "The geneses of a source's traits, by name, as kept in traits/geneses.yml. It covers only the traits the source has now: a genesis is removed along with its trait, and a trait with none has no recorded genesis."
})
