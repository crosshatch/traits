import { Schema as S } from "effect"

import type { Violation } from "../Report/Violation.ts"
import type { Digest, FilePin, Threshold } from "../schema/index.ts"
import type { Dismissal } from "./Dismissal.ts"
import { SegmentAssessment, verdict } from "./SegmentAssessment.ts"

/** A violation or dismissal tied to the exact versions of the source and of the trait's criteria assessed together. */
export interface PinnedAssessment<T extends Violation | Dismissal> {
  readonly assessmentKey?: Digest.Digest
  readonly file: FilePin.FilePin
  readonly trait: FilePin.FilePin
  readonly value: T
}

export const isDismissalValid = (threshold: Threshold.Threshold, segment: SegmentAssessment) =>
  segment.dismissed === undefined || verdict(threshold, segment)._tag === "Dismissed"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  segments: S.NonEmptyArray(SegmentAssessment)
}).annotate({ description: "The model's assessment of one trait against one file, segment by segment." })
