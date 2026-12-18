import { Array } from "effect"

import type { Dispute } from "../Assessment/Dispute.ts"
import * as Location from "../schema/Location.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { Report, Violation } from "./Report.ts"

export interface Finding {
  readonly path: WorkspacePath
  readonly violation: Violation
}

const subject = (item: Finding | Dispute) => ("violation" in item ? item.violation : item)

export const equivalence = (a: Finding | Dispute, b: Finding | Dispute) => {
  const left = subject(a)
  const right = subject(b)
  return a.path === b.path && left.trait === right.trait && Location.equivalence(left.location, right.location)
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

const at = (path: string, location?: Location.Location) =>
  location === undefined
    ? path
    : `${path}:${location.start.line}:${location.start.column}-${location.end.line}:${location.end.column}`

export const render = (item: Finding | Dispute): string => {
  const { trait, location } = subject(item)
  return `${at(item.path, location)}  ${"violation" in item ? "violation" : "disputed"}  ${trait}`
}
