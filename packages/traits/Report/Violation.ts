import { Schema as S, Struct } from "effect"

import { PositionRange } from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"

/** Identifies a violation within a report or an MCP session. */
export type FindingId = typeof FindingId.Type
export const FindingId = S.Int.check(S.isGreaterThan(0)).pipe(S.brand("traits/Report/FindingId"))

export const ViolationMetadata = S.Struct({
  id: FindingId,
  /** Only completed assessments without preludes support dismissal. */
  dismissible: S.Boolean
})

/** One place where a trait's assertion does not hold. */
export type Violation = typeof Violation.Type
export const Violation = ViolationMetadata.mapFields(
  Struct.assign({
    trait: WorkspacePath,
    /** Omitted when the violation applies to the whole file. */
    location: PositionRange.pipe(S.optionalKey),
    /** The model's probability that the assertion holds. The closer to the threshold, the less certain the finding. */
    adherence: Probability,
    threshold: Threshold
  })
)
