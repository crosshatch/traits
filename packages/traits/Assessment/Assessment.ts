import { Schema as S } from "effect"

import type { Violation } from "../Report/Violation.ts"
import type { FilePin } from "../schema/FilePin.ts"
import type { Threshold } from "../schema/Threshold.ts"
import type { Dismissal } from "./Dismissal.ts"
import { SegmentAssessment, verdict } from "./SegmentAssessment.ts"

/** A violation or dismissal tied to the exact source and trait versions assessed together. */
export interface PinnedAssessment<T extends Violation | Dismissal> {
  readonly file: FilePin
  readonly trait: FilePin
  readonly value: T
}

export const isDismissalValid = (threshold: Threshold, segment: SegmentAssessment) =>
  segment.dismissed === undefined || verdict(threshold, segment)._tag === "Dismissed"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  segments: S.NonEmptyArray(SegmentAssessment)
}).annotate({ description: "The model's assessment of one trait against one file, segment by segment." })
