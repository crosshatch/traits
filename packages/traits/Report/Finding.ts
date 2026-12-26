import { Array, Effect, pipe, Schema as S } from "effect"

import { SegmentScores, UncertaintyReason } from "../Assessment/index.ts"
import { PositionRange, Reason, Threshold, WorkspacePath } from "../schema/index.ts"
import { DeviationMetadata } from "./Deviation.ts"
import type { Report } from "./Report.ts"

/** What one segment's scores amount to under the threshold. */
export type FindingVerdict = typeof FindingVerdict.Type
export const FindingVerdict = S.TaggedUnion({
  Conforming: {},
  NotApplicable: {},
  Uncertain: { reason: UncertaintyReason },
  Deviation: { metadata: DeviationMetadata },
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
  S.makeFilter(({ scores, verdict }) => verdict._tag !== "Deviation" || scores.conformance !== undefined, {
    message: "A deviation needs a positive applicability and a conformance score."
  })
)

export const deviations = (report: Report | undefined) =>
  Array.flatMap(report?.findings ?? [], ({ path, trait, location, scores: { conformance }, threshold, verdict }) =>
    verdict._tag === "Deviation" && conformance !== undefined
      ? [
          {
            path,
            deviation: { metadata: verdict.metadata, trait, ...(location && { location }), conformance, threshold }
          }
        ]
      : []
  )

export const render = Effect.fnUntraced(function* ({ path, trait, location, verdict }: Finding) {
  const status = verdict._tag === "Dismissed" ? "dismissed" : "deviation"
  const range =
    location === undefined ? undefined : yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))
  return `${path}${range === undefined ? "" : `:${range}`}  ${status}  ${trait}`
})
