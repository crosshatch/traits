import { Array } from "effect"

import { PositionRange } from "../schema/index.ts"
import * as Format from "../util/Format.ts"
import type { FindingId } from "./Deviation.ts"
import type { Finding } from "./Finding.ts"
import type { Report } from "./Report.ts"

export interface Comparison {
  readonly reported: number
  readonly fixed: number
  readonly dismissed: number
  readonly remaining: number
  readonly new: number
  readonly unverified: number
  readonly incomplete: number
}

/** Count dismissals accepted in this review by ID. Otherwise match by path, trait and exact range. */
export const make = ({
  before,
  after,
  acceptedIds
}: {
  readonly before: Report
  readonly after: Report | undefined
  readonly acceptedIds?: ReadonlySet<FindingId> | undefined
}): Comparison => {
  const previous = Array.filter(before.findings, ({ verdict }) => verdict._tag === "Deviation")
  const current = Array.filter(after?.findings ?? [], ({ verdict }) => verdict._tag === "Deviation")
  const accepted = Array.filter(after?.findings ?? [], ({ verdict }) => verdict._tag === "Dismissed")
  const incomplete = after?.incomplete ?? []
  let dismissed = 0
  let remaining = 0
  let unverified = 0
  for (const { path, trait, location, verdict } of previous) {
    const matches = (other: Finding) =>
      other.path === path && other.trait === trait && PositionRange.equals(other.location, location)
    if (
      acceptedIds === undefined
        ? Array.some(accepted, matches)
        : verdict._tag === "Deviation" && acceptedIds.has(verdict.id)
    )
      dismissed++
    else if (Array.some(current, matches)) remaining++
    else if (Array.some(incomplete, (unfinished) => unfinished.path === path && unfinished.check.trait === trait))
      unverified++
  }
  return {
    reported: previous.length,
    fixed: previous.length - remaining - unverified - dismissed,
    dismissed,
    remaining,
    new: current.length - remaining,
    unverified,
    incomplete: incomplete.length
  }
}

export const render = (result: Comparison, mode: "review" | "fix"): string => {
  const { reported, fixed, dismissed, remaining, unverified, incomplete } = result
  if (mode === "review") return `Reported: ${reported} · Dismissed: ${dismissed} · Remaining: ${remaining}`
  return `Fixed: ${fixed}. Dismissed: ${dismissed}. Remaining: ${remaining}. New: ${result.new}. Unverified: ${unverified}.${incomplete === 0 ? "" : ` Verification incomplete (${Format.pluralize(incomplete, "unfinished check")}).`}`
}
