import { Schema as S } from "effect"

import * as Trait from "../Trait.ts"
import { TraitGuidance } from "../TraitGuidance.ts"
import { FileEvaluation } from "./FileEvaluation.ts"

export type Evaluation = typeof Evaluation.Type
export const Evaluation = S.Struct({
  fileEvaluations: S.NonEmptyArray(FileEvaluation),
  traits: S.Record(Trait.TraitName, TraitGuidance)
})
