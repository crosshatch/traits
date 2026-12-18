import { Schema as S } from "effect"

import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { ResolvedTrait } from "../Trait/index.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import { FileEvaluation } from "./FileEvaluation.ts"

/** The outcome of one run: every selected file against every selected trait that has an assertion, apart from the files that the path patterns of every such trait rule out, which are not read. */
export type Evaluation = typeof Evaluation.Type
export const Evaluation = S.Struct({
  model: DecisionModelFromString,
  traits: S.Array(ResolvedTrait),
  /** Keyed by workspace-relative input path. */
  files: S.Record(WorkspacePath, FileEvaluation)
})
