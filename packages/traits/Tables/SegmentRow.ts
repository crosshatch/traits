import { Schema as S } from "effect"

import { scoresFromProbabilities, SegmentAssessment } from "../Assessment/SegmentAssessment.ts"
import type { segments } from "./segments.ts"

const isSegment = S.is(SegmentAssessment)

export const toAssessment = ({
  startLine,
  startColumn,
  endLine,
  endColumn,
  compliantProbability,
  violationProbability,
  notApplicableProbability,
  dismissed
}: segments["$inferSelect"]): SegmentAssessment | undefined => {
  const wholeFile = startLine === null && startColumn === null && endLine === null && endColumn === null
  const segment = {
    scores: scoresFromProbabilities({
      compliant: compliantProbability,
      violation: violationProbability,
      "not-applicable": notApplicableProbability
    }),
    ...(!wholeFile && {
      location: { start: { line: startLine, column: startColumn }, end: { line: endLine, column: endColumn } }
    }),
    ...(dismissed !== null && { dismissed })
  }
  return isSegment(segment) ? segment : undefined
}

export const fromAssessment = ({ location, scores: { probabilities }, dismissed }: SegmentAssessment) =>
  ({
    startLine: location?.start.line ?? null,
    startColumn: location?.start.column ?? null,
    endLine: location?.end.line ?? null,
    endColumn: location?.end.column ?? null,
    compliantProbability: probabilities.compliant,
    violationProbability: probabilities.violation,
    notApplicableProbability: probabilities["not-applicable"],
    dismissed: dismissed ?? null
  }) satisfies Omit<segments["$inferInsert"], "id" | "assessment">
