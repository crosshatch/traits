import { Result } from "effect"

import { IncompleteAssessmentReason, type SegmentAssessment } from "../../Assessment/index.ts"
/** How one trait fared against one segment: the model's assessment, or why there is none. */
export type SegmentResult = Result.Result<SegmentAssessment, IncompleteAssessmentReason.IncompleteAssessmentReason>

/** The model gave no answer that can be read. */
export const invalid: SegmentResult = Result.fail(
  IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({})
)

/** Nothing was asked, because the allowance had run out. */
export const allowanceExhausted: SegmentResult = Result.fail(
  IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
)

export const unavailable: SegmentResult = Result.fail(
  IncompleteAssessmentReason.IncompleteAssessmentReason.cases.ModelUnavailable.make({})
)
