import { Array } from "effect"

import * as Dispute from "../Assessment/Dispute.ts"
import * as Location from "../schema/Location.ts"
import { formatCount } from "../util/formatCount.ts"
import { findings } from "./Finding.ts"
import { counts, type Report } from "./Report.ts"

export interface Comparison {
  readonly reported: number
  readonly fixed: number
  readonly disputed: number
  readonly remaining: number
  readonly new: number
  readonly unverified: number
  readonly incomplete: number
}

/** Match findings by path, trait and exact source range across two reports. */
export const make = (
  before: Report,
  after: Report | undefined,
  accepted: ReadonlyArray<Dispute.Dispute> = []
): Comparison => {
  const { incomplete } = counts(after)
  const previous = findings(before)
  const current = findings(after)
  let disputed = 0
  let remaining = 0
  let unverified = 0
  for (const { path, violation } of previous) {
    if (Array.some(accepted, (item) => Dispute.matches(item, path, violation.trait, violation.location))) {
      disputed++
      continue
    }
    if (
      Array.some(
        current,
        (next) =>
          next.path === path &&
          next.violation.trait === violation.trait &&
          Location.equivalence(next.violation.location, violation.location)
      )
    ) {
      remaining++
    } else if (
      Array.some(
        after?.files ?? [],
        (file) => file.path === path && Array.some(file.incomplete ?? [], (check) => check.trait === violation.trait)
      )
    ) {
      unverified++
    }
  }
  return {
    reported: previous.length,
    fixed: previous.length - remaining - unverified - disputed,
    disputed,
    remaining,
    new: current.length - remaining,
    unverified,
    incomplete
  }
}

export const render = (result: Comparison, mode: "confirm" | "fix"): string => {
  const { reported, fixed, disputed, remaining, unverified, incomplete } = result
  if (mode === "confirm") return `Reported: ${reported} · Disputed: ${disputed} · Remaining: ${remaining}`
  const message = `Fixed: ${fixed}. Disputed: ${disputed}. Remaining: ${remaining}. New: ${result.new}. Unverified: ${unverified}.`
  return incomplete === 0
    ? message
    : `${message} Verification incomplete (${formatCount(incomplete, "unfinished check")}).`
}
