import { Array, Effect, pipe, Record, Schema as S } from "effect"

import type { Dismissal, PinnedDismissal } from "../Assessment/Dismissal.ts"
import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import { dismissible, type Evaluation } from "../EvaluationResult/Evaluation.ts"
import type { FilePin } from "../Input/FilePin.ts"
import { PositionRangeFromString } from "../schema/PositionRange.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { Trait, TraitGuidance, TraitName } from "../Trait/index.ts"
import * as Format from "../util/Format.ts"
import { IncompleteCheck } from "./FileFindings.ts"
import * as Finding from "./Finding.ts"
import { inconclusive } from "./Inconclusive.ts"
import type { FindingId, Violation } from "./Violation.ts"

/** Each assessed segment appears once. Unfinished checks may also have partial findings. */
export type Report = typeof Report.Type
export const Report = S.Struct({
  findings: S.Array(Finding.Finding),
  incomplete: S.Array(S.Struct({ path: WorkspacePath, ...IncompleteCheck.fields })),
  guidance: S.Record(TraitName, S.Struct({ ...TraitGuidance.fields, subject: Trait.fields.subject }))
}).check(
  S.makeFilter(({ findings, incomplete }) => findings.length > 0 || incomplete.length > 0, {
    message: "A report needs at least one finding or unfinished check."
  })
)

export const hasInconclusive = (report: Report) =>
  Array.some(report.findings, ({ verdict }) => verdict._tag === "Inconclusive")

export const needsAttention = (report: Report | undefined): boolean =>
  report !== undefined && (hasIncomplete(report) || hasViolations(report) || hasInconclusive(report))

export interface PinnedFinding {
  readonly file: FilePin
  readonly trait: FilePin
  readonly violation: Violation
}

/** The finding supplies the source coordinates. Only the explanation comes from the agent. */
export const pinDismissal = (
  { file, trait, violation: { trait: name, location } }: PinnedFinding,
  reason: Dismissal["reason"]
): PinnedDismissal => ({
  file,
  trait,
  dismissal: { path: file.path, trait: name, ...(location !== undefined && { location }), reason }
})

/** Skip ineligible IDs unless the caller needs to distinguish them from expired IDs. */
export const indexFindings = <const A = never>(report: Report | undefined, evaluation: Evaluation, ineligible?: A) => {
  const byId = new Map<FindingId, PinnedFinding | A>()
  if (report === undefined) return byId
  const eligible = dismissible(evaluation)
  for (const { path, violation } of Finding.violations(report)) {
    const target = violation.dismissible ? eligible(path, violation.trait) : undefined
    if (target !== undefined) byId.set(violation.id, { ...target, violation })
    else if (ineligible !== undefined) byId.set(violation.id, ineligible)
  }
  return byId
}

/** Whether any check could not finish, so the run cannot vouch for what it left out. */
export const hasIncomplete = (report: Report): boolean => report.incomplete.length > 0

export const hasUnfundedChecks = (report: Report): boolean =>
  Array.some(report.incomplete, ({ reason }) => reason._tag === "AllowanceExhausted")

export const hasViolations = (report: Report): boolean =>
  Array.some(report.findings, ({ verdict }) => verdict._tag === "Violation")

export const counts = (report: Report | undefined) => {
  const paths = new Set<WorkspacePath>()
  let violations = 0
  for (const { path, verdict } of report?.findings ?? []) {
    if (verdict._tag !== "Violation") continue
    violations++
    paths.add(path)
  }
  return { violations, files: paths.size, incomplete: report?.incomplete.length ?? 0 }
}

/** Format findings and unfinished checks separately so an incomplete run cannot look clean. */
export const render = Effect.fnUntraced(function* (report: Report) {
  const lines = yield* Effect.forEach(
    Finding.dismissals(report),
    (dismissal) => Finding.render(dismissal.path, dismissal),
    { concurrency: 1 }
  )
  for (const { path, violation } of Finding.violations(report)) {
    const line = yield* Finding.render(path, violation)
    lines.push(line)
  }
  for (const { path, trait, reason } of report.incomplete) {
    lines.push(`${path}  incomplete  ${trait} — ${IncompleteAssessmentReason.render(reason)}`)
  }
  for (const [trait, group] of Record.toEntries(inconclusive(report) ?? {})) {
    lines.push(
      `${trait}  inconclusive  ${Format.pluralize(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`
    )
    if (group.subject !== undefined) lines.push(`  Subject: ${group.subject}`)
    if (group.assertion !== undefined) lines.push(`  Assertion: ${group.assertion}`)
    for (const { path, location, reason, applicability, adherence } of group.segments) {
      const at =
        location === undefined ? path : `${path}:${yield* pipe(location, S.encodeEffect(PositionRangeFromString))}`
      const scores = [`applicability ${applicability}`]
      if (adherence !== undefined) scores.push(`adherence ${adherence}`)
      lines.push(`  ${at}  review ${reason === "applicability" ? "subject" : "assertion"}  ${Array.join(scores, ", ")}`)
    }
  }
  return Array.join(lines, "\n")
})
