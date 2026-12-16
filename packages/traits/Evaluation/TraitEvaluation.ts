import { Schema as S } from "effect"

import { Assessment } from "./Assessment.ts"
import { IncompleteReason } from "./IncompleteReason.ts"

/** The outcome of evaluating one trait against one file. */
export type TraitEvaluation = typeof TraitEvaluation.Type
export const TraitEvaluation = S.TaggedUnion({
  /** A filter miss: the trait's path or content patterns rule the file out, which counts as a pass. */
  Excluded: { by: S.Literals(["path", "content"]) },
  /** Every segment was assessed. The only outcome worth persisting. */
  Assessed: { assessment: Assessment },
  /** The assessment could not finish. Segments assessed before it stopped keep their findings. */
  Incomplete: { reason: IncompleteReason, partial: Assessment.pipe(S.optionalKey) }
})
