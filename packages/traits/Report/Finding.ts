import { Array } from "effect"

import type { Dispute } from "../Assessment/Dispute.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { Report, Violation } from "./Report.ts"

export interface Finding {
  readonly path: WorkspacePath
  readonly violation: Violation
}

/** The finding supplies the source coordinates. Only the explanation comes from the agent. */
export const disputeFor = (item: Finding, reason: Dispute["reason"]): Dispute => {
  const {
    path,
    violation: { trait, location }
  } = item
  return { path, trait, ...(location === undefined ? {} : { location }), reason }
}

export const findings = (report: Report | undefined): ReadonlyArray<Finding> =>
  Array.flatMap(report?.files ?? [], ({ path, violations }) =>
    Array.map(violations ?? [], (violation) => ({ path, violation }))
  )
