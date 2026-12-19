import { Schema as S } from "effect"

import { PositionRange } from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { Threshold } from "../schema/Threshold.ts"
import { TraitName } from "../Trait/index.ts"

/** Identifies a violation within a CLI review or an MCP session. */
export type FindingId = typeof FindingId.Type
export const FindingId = S.Int.check(S.isGreaterThan(0)).pipe(S.brand("traits/Report/FindingId"))

/** One place where a trait's assertion does not hold. */
export type Violation = typeof Violation.Type
export const Violation = S.Struct({
  /** Assigned when a finding can be referenced in a review or dispute. */
  id: FindingId.pipe(S.optionalKey),
  trait: TraitName,
  /** Omitted when the violation applies to the whole file. */
  location: PositionRange.pipe(S.optionalKey),
  /** The model's probability that the assertion holds. The closer to the threshold, the less certain the finding. */
  adherence: Probability,
  threshold: Threshold
})
