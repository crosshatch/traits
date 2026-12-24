import { Schema as S, Struct } from "effect"

import { PositionRange, Probability, Threshold, WorkspacePath } from "../schema/index.ts"

/** Identifies a deviation within a report or an MCP session. */
export type FindingId = typeof FindingId.Type
export const FindingId = S.Int.check(S.isGreaterThan(0)).pipe(S.brand("traits/Report/FindingId"))

export const DeviationMetadata = S.Struct({
  id: FindingId,
  /** Only completed assessments without preludes support dismissal. */
  dismissible: S.Boolean
})

/** One place where a trait's assertion does not hold. */
export type Deviation = typeof Deviation.Type
export const Deviation = DeviationMetadata.mapFields(
  Struct.assign({
    trait: WorkspacePath,
    /** Omitted when the deviation applies to the whole file. */
    location: PositionRange.PositionRange.pipe(S.optionalKey),
    /** The model's probability that the assertion holds. The closer to the threshold, the less certain the finding. */
    conformance: Probability,
    threshold: Threshold.Threshold
  })
)
