import { Result } from "effect"

import { IncompleteAssessmentReason } from "../Assessment/IncompleteAssessmentReason.ts"
import type { SegmentAssessment } from "../Assessment/SegmentAssessment.ts"
/** How one trait fared against one segment: the model's assessment, or why there is none. */
export type SegmentResult = Result.Result<SegmentAssessment, IncompleteAssessmentReason>

/** The model gave no answer that can be read. */
export const invalid: SegmentResult = Result.fail(IncompleteAssessmentReason.cases.InvalidModelResponse.make({}))

/** Nothing was asked, because the allowance had run out. */
export const allowanceExhausted: SegmentResult = Result.fail(
  IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
)

export const unavailable: SegmentResult = Result.fail(IncompleteAssessmentReason.cases.ModelUnavailable.make({}))
