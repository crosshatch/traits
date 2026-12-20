import { Schema as S } from "effect"

import { SegmentAssessment } from "../Assessment/SegmentAssessment.ts"
import type { segments } from "./segments.ts"

const isSegment = S.is(SegmentAssessment)

export const toAssessment = ({
  startLine,
  startColumn,
  endLine,
  endColumn,
  applicability,
  adherence,
  dismissed
}: segments["$inferSelect"]): SegmentAssessment | undefined => {
  const wholeFile = startLine === null && startColumn === null && endLine === null && endColumn === null
  const segment = {
    applicability,
    ...(!wholeFile && {
      location: { start: { line: startLine, column: startColumn }, end: { line: endLine, column: endColumn } }
    }),
    ...(adherence !== null && { adherence }),
    ...(dismissed !== null && { dismissed })
  }
  return isSegment(segment) ? segment : undefined
}

export const fromAssessment = ({
  location,
  applicability,
  adherence,
  dismissed
}: SegmentAssessment): Omit<segments["$inferInsert"], "id" | "assessment"> => ({
  startLine: location?.start.line ?? null,
  startColumn: location?.start.column ?? null,
  endLine: location?.end.line ?? null,
  endColumn: location?.end.column ?? null,
  applicability,
  adherence: adherence ?? null,
  dismissed: dismissed ?? null
})
