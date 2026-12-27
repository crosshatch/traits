import { Schema as S } from "effect"

import type { FilePin } from "../schema/index.ts"
import { SegmentAssessment } from "./SegmentAssessment.ts"

/** A suspicion or dismissal tied to the exact versions of the source and of the trait's criteria assessed together. */
export interface PinnedAssessment<T> {
  readonly file: FilePin.FilePin
  readonly trait: FilePin.FilePin
  readonly value: T
}

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  segments: S.NonEmptyArray(SegmentAssessment)
}).annotate({ description: "The model's assessment of one trait against one file, segment by segment." })
