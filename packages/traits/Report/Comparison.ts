import { Array } from "effect"

import type { Dispute } from "../Assessment/Dispute.ts"
import { formatCount } from "../util/formatCount.ts"
import * as Finding from "./Finding.ts"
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
export const make = (before: Report, after: Report | undefined, accepted: ReadonlyArray<Dispute> = []): Comparison => {
  const { incomplete } = counts(after)
  const previous = Finding.findings(before)
  const current = Finding.findings(after)
  let disputed = 0
  let remaining = 0
  let unverified = 0
  for (const finding of previous) {
    if (Array.some(accepted, (item) => Finding.equivalence(item, finding))) {
      disputed++
      continue
    }
    if (Array.some(current, (next) => Finding.equivalence(next, finding))) {
      remaining++
    } else if (
      Array.some(
        after?.files ?? [],
        (file) =>
          file.path === finding.path &&
          Array.some(file.incomplete ?? [], (check) => check.trait === finding.violation.trait)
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
