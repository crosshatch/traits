import * as Array from "effect/Array"

import { suspicions } from "./Finding.ts"
import type { Report } from "./Report.ts"
import type { FindingId } from "./Suspicion.ts"

export interface Comparison {
  readonly reported: number
  readonly dismissed: number
  readonly remaining: number
}

/** Count which of the reported suspicions a review dismissed, by the IDs of the dismissals it accepted. */
export const make = (review: { readonly before: Report; readonly acceptedIds: ReadonlySet<FindingId> }): Comparison => {
  const previous = suspicions(review.before)
  const dismissed = Array.countBy(previous, (entry) => review.acceptedIds.has(entry.suspicion.metadata.id))
  return { reported: previous.length, dismissed, remaining: previous.length - dismissed }
}

export const render = (comparison: Comparison): string =>
  `Reported: ${comparison.reported} · Dismissed: ${comparison.dismissed} · Remaining: ${comparison.remaining}`
