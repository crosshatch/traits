import { Array, Effect, pipe, Schema as S } from "effect"

import type { Dispute } from "../Assessment/Dispute.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { Report } from "./Report.ts"
import type { Violation } from "./Violation.ts"

export interface Finding {
  readonly path: WorkspacePath
  readonly violation: Violation
}

const subject = (item: Finding | Dispute) => ("violation" in item ? item.violation : item)

export const equivalence = (a: Finding | Dispute, b: Finding | Dispute) => {
  const left = subject(a)
  const right = subject(b)
  return a.path === b.path && left.trait === right.trait && PositionRange.equivalence(left.location, right.location)
}

/** The finding supplies the source coordinates. Only the explanation comes from the agent. */
export const disputeFor = ({ path, violation: { trait, location } }: Finding, reason: Dispute["reason"]): Dispute => ({
  path,
  trait,
  ...(location === undefined ? {} : { location }),
  reason
})

export const findings = (report: Report | undefined): ReadonlyArray<Finding> =>
  Array.flatMap(report?.files ?? [], ({ path, violations }) =>
    Array.map(violations ?? [], (violation) => ({ path, violation }))
  )

export const render = Effect.fnUntraced(function* (item: Finding | Dispute) {
  const { trait, location } = subject(item)
  const at =
    location === undefined
      ? item.path
      : `${item.path}:${yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))}`
  return `${at}  ${"violation" in item ? "violation" : "disputed"}  ${trait}`
})
