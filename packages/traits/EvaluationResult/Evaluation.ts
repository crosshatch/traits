import { Record, Schema as S } from "effect"

import { validDisputes } from "../Assessment/Assessment.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { ResolvedTrait } from "../Trait/index.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import { FileEvaluation } from "./FileEvaluation.ts"
import { assessment } from "./TraitEvaluation.ts"

/** The outcome of one run: every selected file against every selected trait that has an assertion, apart from the files that the path patterns of every such trait rule out, which are not read. */
export type Evaluation = typeof Evaluation.Type
export const Evaluation = S.Struct({
  model: DecisionModelFromString,
  threshold: Threshold,
  traits: S.Array(ResolvedTrait),
  /** Keyed by workspace-relative input path. */
  files: S.Record(WorkspacePath, FileEvaluation)
}).check(
  S.makeFilter(({ threshold, files }) => {
    for (const file of Record.values(files)) {
      for (const outcome of Record.values(file.traits)) {
        const result = assessment(outcome)
        if (result !== undefined && !validDisputes(result, threshold))
          return "Only a violating segment can be disputed."
      }
    }
    return true
  })
)
