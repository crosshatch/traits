import { Schema as S } from "effect"

import * as Trait from "../Trait.ts"
import { Location } from "../util/schema/Location.ts"

/** The check of one trait against one file, or against one segment of it. */
export type SegmentEvaluation = typeof SegmentEvaluation.Type
export const SegmentEvaluation = S.Struct({
  /** The lines of the file the check covers, counted from 1; omitted when it covers the whole file. */
  location: Location.pipe(S.optionalKey),
  violations: S.NonEmptyArray(Trait.TraitName)
}).annotate({ description: "The check of one trait against one file, or against one segment of it." })
