import { scoresFromProbabilities } from "../Assessment/SegmentAssessment.ts"

/** Construct the three-way model output for a test's desired score pair. */
export const testScores = (applicability: number, adherence = 0) =>
  scoresFromProbabilities({
    compliant: applicability * adherence,
    violation: applicability * (1 - adherence),
    "not-applicable": 1 - applicability
  })
