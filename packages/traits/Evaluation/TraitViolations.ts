import { Schema as S } from "effect"

import * as Trait from "../Trait.ts"
import { TraitGuidance } from "../TraitGuidance.ts"
import { FileViolations } from "./FileViolations.ts"

export type TraitViolations = typeof TraitViolations.Type
export const TraitViolations = S.Struct({
  files: S.NonEmptyArray(FileViolations),
  guidance: S.Record(Trait.TraitName, TraitGuidance)
})
