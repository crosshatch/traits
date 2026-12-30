import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import { SegmentScores, UncertaintyReason } from "../Assessment/index.ts"
import { PositionRange, Reason, Threshold, WorkspacePath } from "../schema/index.ts"
import type { Report } from "./Report.ts"
import { SuspicionMetadata } from "./Suspicion.ts"

/** What one segment's scores amount to under the threshold. */
export type FindingVerdict = typeof FindingVerdict.Type
export const FindingVerdict = S.TaggedUnion({
  Conforming: {},
  NotApplicable: {},
  Uncertain: { reason: UncertaintyReason },
  Suspicion: { metadata: SuspicionMetadata },
  Dismissed: { reason: Reason }
})

/** One assessed segment, including the original scores even after a dismissal. */
export type Finding = typeof Finding.Type
export const Finding = S.Struct({
  scores: SegmentScores,
  path: WorkspacePath,
  trait: WorkspacePath,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  threshold: Threshold.Threshold,
  verdict: FindingVerdict
}).check(
  S.makeFilter((finding) => finding.verdict._tag !== "Suspicion" || finding.scores.conformance !== undefined, {
    identifier: "SuspicionConformance",
    title: "Suspicion conformance",
    description: "A suspicion carries the conformance score it was judged by.",
    message: "A suspicion needs a positive applicability and a conformance score."
  })
)

export const suspicions = (report: Report | undefined) =>
  Array.flatMap(report?.findings ?? [], ({ path, trait, location, scores, threshold, verdict }) =>
    verdict._tag === "Suspicion" && scores.conformance !== undefined
      ? [
          {
            path,
            suspicion: {
              metadata: verdict.metadata,
              trait,
              ...(location && { location }),
              conformance: scores.conformance,
              threshold
            }
          }
        ]
      : []
  )

export const render = Effect.fnUntraced(function* ({ path, trait, location, verdict }: Finding) {
  const status = verdict._tag === "Dismissed" ? "dismissed" : "suspicion"
  const range =
    location === undefined ? undefined : yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))
  return `${path}${range === undefined ? "" : `:${range}`}  ${status}  ${trait}`
})
