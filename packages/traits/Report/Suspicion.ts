import * as S from "effect/Schema"

import { PositionRange, Probability, Threshold, WorkspacePath } from "../schema/index.ts"

/** Identifies a suspicion within a report or an MCP session. */
export type FindingId = typeof FindingId.Type
export const FindingId = S.Int.check(S.isGreaterThan(0)).pipe(S.brand("traits/Report/FindingId"))

export const SuspicionMetadata = S.Struct({
  id: FindingId,
  /** Only completed assessments without preludes support dismissal. */
  dismissible: S.Boolean.annotateKey({ description: "Only completed assessments without preludes support dismissal." })
})

/** One place where a trait's assertion does not hold. */
export type Suspicion = typeof Suspicion.Type
export const Suspicion = S.Struct({
  metadata: SuspicionMetadata,
  trait: WorkspacePath,
  /** Omitted when the suspicion applies to the whole file. */
  location: PositionRange.PositionRange.annotateKey({
    description: "Omitted when the suspicion applies to the whole file."
  }).pipe(S.optionalKey),
  /** The model's probability that the assertion holds. The closer to the threshold, the less certain the finding. */
  conformance: Probability.annotateKey({
    description:
      "The model's probability that the assertion holds. The closer to the threshold, the less certain the finding."
  }),
  threshold: Threshold.Threshold
}).annotate({ identifier: "Suspicion" })
