import * as S from "effect/Schema"

import { scoresFromProbabilities, SegmentAssessment } from "./SegmentAssessment.ts"

/** The columns of a saved segment that hold what the model assessed. The four position columns are null when it covers the whole file. */
export interface SegmentRow {
  readonly startLine: number | null
  readonly startColumn: number | null
  readonly endLine: number | null
  readonly endColumn: number | null
  readonly conformingProbability: number
  readonly violatingProbability: number
  readonly notApplicableProbability: number
  /** The agent's reason for dismissal. */
  readonly dismissed: string | null
}

export const toAssessment = ({
  startLine,
  startColumn,
  endLine,
  endColumn,
  conformingProbability,
  violatingProbability,
  notApplicableProbability,
  dismissed
}: SegmentRow): SegmentAssessment | undefined => {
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

export const fromAssessment = ({ location, scores, dismissed }: SegmentAssessment): SegmentRow => ({
  startLine: location?.start.line ?? null,
  startColumn: location?.start.column ?? null,
  endLine: location?.end.line ?? null,
  endColumn: location?.end.column ?? null,
  conformingProbability: scores.probabilities.conforming,
  violatingProbability: scores.probabilities.violating,
  notApplicableProbability: scores.probabilities["not-applicable"],
  dismissed: dismissed ?? null
})

/** Identifies the location a segment row covers within its assessment. */
export const locationKey = (
  row: Pick<SegmentRow, "startLine" | "startColumn" | "endLine" | "endColumn"> & { readonly assessment: number }
) => `${row.assessment}:${row.startLine}:${row.startColumn}:${row.endLine}:${row.endColumn}`
