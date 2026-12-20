import { Array, Effect, pipe, Record, Schema as S, Struct } from "effect"

import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import type { Dismissal, PinnedAssessment } from "../Assessment/index.ts"
import type { SegmentScores } from "../Assessment/SegmentAssessment.ts"
import { dismissible, type Evaluation } from "../EvaluationResult/Evaluation.ts"
import { PositionRangeFromString } from "../schema/PositionRange.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitGuidance, TraitName } from "../Trait/index.ts"
import * as Format from "../util/Format.ts"
import { IncompleteCheck } from "./FileFindings.ts"
import * as Finding from "./Finding.ts"
import { inconclusive } from "./Inconclusive.ts"
import type { FindingId, Violation } from "./Violation.ts"

export type ReportResults = typeof ReportResults.Type
export const ReportResults = S.Struct({
  findings: S.Array(Finding.Finding),
  incomplete: S.Array(S.Struct({ path: WorkspacePath, ...IncompleteCheck.fields }))
})

/** Each assessed segment appears once. Unfinished checks may also have partial findings. */
export type Report = typeof Report.Type
export const Report = ReportResults.mapFields(
  Struct.assign({
    guidance: S.Record(TraitName, TraitGuidance)
  })
).check(
  S.makeFilter(({ findings, incomplete }) => findings.length > 0 || incomplete.length > 0, {
    message: "A report needs at least one finding or unfinished check."
  })
)

export const hasInconclusive = (report: Report) =>
  Array.some(report.findings, ({ verdict }) => verdict._tag === "Inconclusive")

export const needsAttention = (report: Report | undefined): boolean =>
  report !== undefined && (hasIncomplete(report) || hasViolations(report) || hasInconclusive(report))

/** The finding supplies the source coordinates. Only the explanation comes from the agent. */
export const pinDismissal = (
  { file, trait, value: { location } }: PinnedAssessment<Violation>,
  reason: Dismissal["reason"]
): PinnedAssessment<Dismissal> => ({
  file,
  trait,
  value: { ...(location !== undefined && { location }), reason }
})

/** Skip ineligible IDs unless the caller needs to distinguish them from expired IDs. */
export const indexFindings = <const A = never>(report: Report | undefined, evaluation: Evaluation, ineligible?: A) => {
  const byId = new Map<FindingId, PinnedAssessment<Violation> | A>()
  if (report === undefined) return byId
  const eligible = dismissible(evaluation, ({ content }) => content.name)
  for (const { path, violation } of Finding.violations(report)) {
    const target = violation.dismissible ? eligible(path, violation.trait) : undefined
    if (target !== undefined) byId.set(violation.id, { ...target, value: violation })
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

export const renderScores = ({ applicability, adherence }: SegmentScores) =>
  adherence === undefined ? `applicability ${applicability}` : `applicability ${applicability}, adherence ${adherence}`

/** Format findings and unfinished checks separately so an incomplete run cannot look clean. */
export const render = Effect.fnUntraced(function* (report: Report) {
  const lines: Array<string> = []
  for (const tag of ["Dismissed", "Violation"] as const) {
    for (const finding of report.findings) {
      if (finding.verdict._tag !== tag) continue
      const line = yield* Finding.render(finding, tag === "Dismissed" ? "dismissed" : "violation")
      lines.push(line)
    }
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
    for (const { path, location, reason, scores } of group.segments) {
      const at =
        location === undefined ? path : `${path}:${yield* pipe(location, S.encodeEffect(PositionRangeFromString))}`
      lines.push(`  ${at}  review ${reason === "applicability" ? "subject" : "assertion"}  ${renderScores(scores)}`)
    }
  }
  return Array.join(lines, "\n")
})
