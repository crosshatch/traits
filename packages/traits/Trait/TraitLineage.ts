import { Schema as S } from "effect"

import { Reason } from "../util/Reason.ts"
import { TraitName } from "./TraitName.ts"

export type TraitLineage = typeof TraitLineage.Type
export const TraitLineage = S.Struct({
  from: S.NonEmptyArray(TraitName).annotateKey({
    description: "The traits this one descends from, by name, as they stood when it did."
  }),
  because: Reason.annotateKey({
    description: "Why the trait descends from them, and what it took from each."
  })
}).annotate({
  description: "Where a trait came from: the traits it descends from, and why."
})
