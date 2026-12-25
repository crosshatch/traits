import { Array } from "effect"

import { PositionRange, type WorkspacePath } from "../schema/index.ts"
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

// Workspace paths exclude NUL, so even paths containing colons remain distinct.
const pair = (path: WorkspacePath, trait: WorkspacePath) => `${path}\0${trait}`
const findingKey = ({ path, trait, location }: Finding) => `${pair(path, trait)}\0${PositionRange.key(location) ?? ""}`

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
  const remainingKeys = new Set(Array.map(current, findingKey))
  const accepted = new Set<string>()
  if (acceptedIds === undefined) {
    for (const finding of after?.findings ?? []) {
      if (finding.verdict._tag === "Dismissed") accepted.add(findingKey(finding))
    }
  }
  const incomplete = after?.incomplete ?? []
  const unfinished = new Set(Array.map(incomplete, ({ path, check }) => pair(path, check.trait)))
  let dismissed = 0
  let remaining = 0
  let unverified = 0
  for (const finding of previous) {
    const key = findingKey(finding)
    const { verdict } = finding
    if (acceptedIds === undefined ? accepted.has(key) : verdict._tag === "Deviation" && acceptedIds.has(verdict.id))
      dismissed++
    else if (remainingKeys.has(key)) remaining++
    else if (unfinished.has(pair(finding.path, finding.trait))) unverified++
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
