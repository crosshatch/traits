import { Schema as S } from "effect"

import { scoresFromProbabilities, SegmentAssessment } from "../Assessment/SegmentAssessment.ts"
import type * as T from "./T.ts"

export const toAssessment = ({
  startLine,
  startColumn,
  endLine,
  endColumn,
  conformingProbability,
  violatingProbability,
  notApplicableProbability,
  dismissed
}: T.segments["$inferSelect"]): SegmentAssessment | undefined => {
  const wholeFile = startLine === null && startColumn === null && endLine === null && endColumn === null
  const segment = {
    scores: scoresFromProbabilities({
      conforming: conformingProbability,
      violating: violatingProbability,
      "not-applicable": notApplicableProbability
    }),
    ...(!wholeFile && {
      location: { start: { line: startLine, column: startColumn }, end: { line: endLine, column: endColumn } }
    }),
    ...(dismissed !== null && { dismissed })
  }
  return S.is(SegmentAssessment)(segment) ? segment : undefined
}

export const fromAssessment = ({ location, scores, dismissed }: SegmentAssessment) =>
  ({
    startLine: location?.start.line ?? null,
    startColumn: location?.start.column ?? null,
    endLine: location?.end.line ?? null,
    endColumn: location?.end.column ?? null,
    conformingProbability: scores.probabilities.conforming,
    violatingProbability: scores.probabilities.violating,
    notApplicableProbability: scores.probabilities["not-applicable"],
    dismissed: dismissed ?? null
  }) satisfies Omit<T.segments["$inferInsert"], "id" | "assessment">

/** Identifies the location a segment row covers within its assessment. */
export const locationKey = (row: T.segments["$inferInsert"]) =>
  `${row.assessment}:${row.startLine}:${row.startColumn}:${row.endLine}:${row.endColumn}`
