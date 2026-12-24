import { Array, Effect, pipe, Schema as S } from "effect"

import { SegmentScores } from "../Assessment/index.ts"
import { PositionRange, Threshold, WorkspacePath } from "../schema/index.ts"
import type { Report } from "./Report.ts"
import { Verdict } from "./Verdict.ts"

/** One assessed segment, including the original scores even after a dismissal. */
export type Finding = typeof Finding.Type
export const Finding = S.Struct({
  scores: SegmentScores,
  path: WorkspacePath,
  trait: WorkspacePath,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  threshold: Threshold.Threshold,
  verdict: Verdict
})

export const deviations = (report: Report | undefined) =>
  Array.flatMap(report?.findings ?? [], ({ path, trait, location, scores: { conformance }, threshold, verdict }) =>
    verdict._tag === "Deviation" && conformance !== undefined
      ? [
          {
            path,
            deviation: {
              id: verdict.id,
              dismissible: verdict.dismissible,
              trait,
              ...(location && { location }),
              conformance,
              threshold
            }
          }
        ]
      : []
  )

export const render = Effect.fnUntraced(function* (
  { path, trait, location }: Finding,
  status: "dismissed" | "deviation"
) {
  const range =
    location === undefined ? undefined : yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))
  return `${path}${range === undefined ? "" : `:${range}`}  ${status}  ${trait}`
})
