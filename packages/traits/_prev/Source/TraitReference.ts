import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"
import { SourceName } from "./SourceName.ts"

export type TraitReference = typeof TraitReference.Type
export const TraitReference = S.Struct({
  source: SourceName,
  name: TraitName
})
