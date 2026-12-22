import { Array } from "effect"

import { PositionRange } from "../schema/index.ts"
import * as Format from "../util/Format.ts"
import type { Finding } from "./Finding.ts"
import type { Report } from "./Report.ts"
import type { FindingId } from "./Violation.ts"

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
  const previous = Array.filter(before.findings, ({ verdict }) => verdict._tag === "Violation")
  const current = Array.filter(after?.findings ?? [], ({ verdict }) => verdict._tag === "Violation")
  const accepted = Array.filter(after?.findings ?? [], ({ verdict }) => verdict._tag === "Dismissed")
  const incomplete = after?.incomplete ?? []
  let dismissed = 0
  let remaining = 0
  let unverified = 0
  for (const { path, trait, location, verdict } of previous) {
    const matches = (other: Finding) =>
      other.path === path && other.trait === trait && PositionRange.equivalence(other.location, location)
    if (
      acceptedIds === undefined
        ? Array.some(accepted, matches)
        : verdict._tag === "Violation" && acceptedIds.has(verdict.id)
    )
      dismissed++
    else if (Array.some(current, matches)) remaining++
    else if (Array.some(incomplete, (check) => check.path === path && check.trait === trait)) unverified++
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

export const render = (result: Comparison, mode: "confirm" | "fix"): string => {
  const { reported, fixed, dismissed, remaining, unverified, incomplete } = result
  if (mode === "confirm") return `Reported: ${reported} · Dismissed: ${dismissed} · Remaining: ${remaining}`
  const message = `Fixed: ${fixed}. Dismissed: ${dismissed}. Remaining: ${remaining}. New: ${result.new}. Unverified: ${unverified}.`
  return incomplete === 0
    ? message
    : `${message} Verification incomplete (${Format.pluralize(incomplete, "unfinished check")}).`
}
