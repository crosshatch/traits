import { Array } from "effect"

import { suspicions } from "./Finding.ts"
import type { Report } from "./Report.ts"
import type { FindingId } from "./Suspicion.ts"

export interface Comparison {
  readonly reported: number
  readonly dismissed: number
  readonly remaining: number
}

/** Count which of the reported suspicions a review dismissed, by the IDs of the dismissals it accepted. */
export const make = ({
  before,
  acceptedIds
}: {
  readonly before: Report
  readonly acceptedIds: ReadonlySet<FindingId>
}): Comparison => {
  const previous = suspicions(before)
  const dismissed = Array.countBy(previous, ({ suspicion }) => acceptedIds.has(suspicion.metadata.id))
  return { reported: previous.length, dismissed, remaining: previous.length - dismissed }
}

export const render = ({ reported, dismissed, remaining }: Comparison): string =>
  `Reported: ${reported} · Dismissed: ${dismissed} · Remaining: ${remaining}`
