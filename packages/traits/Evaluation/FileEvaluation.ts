import { Schema as S } from "effect"

import { SegmentEvaluation } from "./SegmentEvaluation.ts"

/** Every trait's check against one file. */
export type FileEvaluation = typeof FileEvaluation.Type
export const FileEvaluation = S.Struct({
  /** The file's path, relative to the workspace root. */
  path: S.String.annotateKey({ description: "The file's path, relative to the workspace root." }),
  /** The check of each trait against each segment of the file, in the order the traits were run and then of the segments. A trait whose match patterns leave the file out is left out. */
  segmentEvaluations: S.Array(SegmentEvaluation).annotateKey({
    description:
      "The check of each trait against each segment of the file, in the order the traits were run and then of the segments. A trait whose match patterns leave the file out is left out."
  })
}).annotate({ description: "Every trait's check against one file." })
