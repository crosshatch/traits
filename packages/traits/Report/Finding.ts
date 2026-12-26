import { Array, Effect, pipe, Schema as S } from "effect"

import { SegmentScores, UncertaintyReason } from "../Assessment/index.ts"
import { PositionRange, Probability, Reason, Threshold, WorkspacePath } from "../schema/index.ts"
import { DeviationMetadata } from "./Deviation.ts"
import type { Report } from "./Report.ts"

const context = {
  path: WorkspacePath,
  trait: WorkspacePath,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  threshold: Threshold.Threshold,
  scores: SegmentScores
}

export const DeviationScores = S.Struct({
  ...SegmentScores.fields,
  applicability: Probability.check(S.isGreaterThan(0)),
  conformance: Probability
})

/** One assessed segment, including the original scores even after a dismissal. */
export type Finding = typeof Finding.Type
export const Finding = S.TaggedUnion({
  Conforming: context,
  NotApplicable: context,
  Uncertain: { ...context, reason: UncertaintyReason },
  Deviation: { ...context, scores: DeviationScores, ...DeviationMetadata.fields },
  Dismissed: { ...context, reason: Reason }
})

export const deviations = (report: Report | undefined) =>
  Array.map(
    Array.filter(report?.findings ?? [], Finding.guards.Deviation),
    ({ path, trait, location, scores, threshold, id, dismissible }) => ({
      path,
      deviation: {
        id,
        dismissible,
        trait,
        ...(location && { location }),
        conformance: scores.conformance,
        threshold
      }
    })
  )

export const render = Effect.fnUntraced(function* ({
  path,
  trait,
  location,
  _tag
}: Extract<Finding, { readonly _tag: "Dismissed" | "Deviation" }>) {
  const status = _tag === "Dismissed" ? "dismissed" : "deviation"
  const range =
    location === undefined ? undefined : yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))
  return `${path}${range === undefined ? "" : `:${range}`}  ${status}  ${trait}`
})
