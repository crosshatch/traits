import { Array, Effect, pipe, Schema as S } from "effect"

import type { Dismissal } from "../Assessment/Dismissal.ts"
import { validScores } from "../Assessment/SegmentAssessment.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitName } from "../Trait/index.ts"
import type { Report } from "./Report.ts"
import { Verdict } from "./Verdict.ts"
import type { Violation } from "./Violation.ts"

/** One assessed segment, including the original scores even after a dismissal. */
export type Finding = typeof Finding.Type
export const Finding = S.Struct({
  path: WorkspacePath,
  trait: TraitName,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  applicability: Probability,
  adherence: Probability.pipe(S.optionalKey),
  threshold: Threshold,
  verdict: Verdict
}).check(
  S.makeFilter(({ applicability, adherence }) => validScores(applicability, adherence), {
    message: "Adherence must be present exactly when applicability is positive."
  })
)

export const violations = (report: Report | undefined) =>
  Array.flatMap(report?.findings ?? [], ({ path, trait, location, adherence, threshold, verdict }) =>
    verdict._tag === "Violation" && adherence !== undefined
      ? [
          {
            path,
            violation: {
              id: verdict.id,
              dismissible: verdict.dismissible,
              trait,
              ...(location !== undefined && { location }),
              adherence,
              threshold
            }
          }
        ]
      : []
  )

export const dismissals = (report: Report | undefined): ReadonlyArray<Dismissal> =>
  Array.flatMap(report?.findings ?? [], ({ path, trait, location, verdict }) =>
    verdict._tag === "Dismissed"
      ? [{ path, trait, ...(location !== undefined && { location }), reason: verdict.reason }]
      : []
  )

export const render = Effect.fnUntraced(function* (path: WorkspacePath, item: Violation | Dismissal) {
  const { trait, location } = item
  const at =
    location === undefined
      ? path
      : `${path}:${yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))}`
  return `${at}  ${"reason" in item ? "dismissed" : "violation"}  ${trait}`
})
