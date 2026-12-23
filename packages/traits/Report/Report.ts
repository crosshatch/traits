import { Array, Effect, pipe, Record, Schema as S, Struct } from "effect"

import {
  type Dismissal,
  IncompleteAssessmentReason,
  type PinnedAssessment,
  type SegmentScores,
  verdict
} from "../Assessment/index.ts"
import { dismissible, type CheckResult } from "../CheckResult/CheckResult.ts"
import * as TraitResult from "../CheckResult/TraitResult.ts"
import { PositionRange, WorkspacePath } from "../schema/index.ts"
import { TraitGuidance } from "../Trait/index.ts"
import * as Format from "../util/Format.ts"
import { IncompleteCheck } from "./FileFindings.ts"
import * as Finding from "./Finding.ts"
import { FindingIdGenerator } from "./FindingIdGenerator.ts"
import { inconclusive } from "./Inconclusive.ts"
import { Verdict } from "./Verdict.ts"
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
    guidance: S.Record(WorkspacePath, TraitGuidance)
  })
).check(
  S.makeFilter(({ findings, incomplete }) => findings.length > 0 || incomplete.length > 0, {
    message: "A report needs at least one finding or unfinished check."
  })
)

/** Collect every assessed segment, including passes and saved dismissals. */
export const make = Effect.fnUntraced(function* ({
  threshold,
  traits,
  files: results
}: CheckResult): Effect.fn.Return<Report | undefined, never, FindingIdGenerator> {
  const nextId = yield* FindingIdGenerator
  const findings: Array<Finding.Finding> = []
  const incomplete: Array<Report["incomplete"][number]> = []
  const guidanceByTrait = new Map<WorkspacePath, (typeof traits)[number]["content"]>()
  for (const [path, file] of Record.toEntries(results)) {
    if (file.digest === undefined) continue
    for (const { pin, content } of traits) {
      const trait = pin.path
      const outcome = Record.has(file.traits, trait) ? file.traits[trait] : undefined
      if (outcome === undefined || outcome._tag === "Excluded") {
        continue
      }
      if (outcome._tag === "Incomplete") {
        incomplete.push({ path, trait, reason: outcome.reason })
      }
      const assessment = TraitResult.assessment(outcome)
      if (assessment === undefined) {
        continue
      }
      const dismissible = TraitResult.isDismissible(outcome, content)
      for (const segment of assessment.segments) {
        const { location, scores } = segment
        const result = verdict(threshold, segment)
        findings.push({
          path,
          trait,
          threshold,
          scores,
          ...(location && { location }),
          verdict: result._tag === "Violation" ? Verdict.cases.Violation.make({ id: nextId(), dismissible }) : result
        })
        if ((result._tag === "Violation" || result._tag === "Inconclusive") && !guidanceByTrait.has(trait)) {
          guidanceByTrait.set(trait, content)
        }
      }
    }
  }
  if (findings.length === 0 && incomplete.length === 0) return undefined
  const guidance = Record.fromIterableWith(guidanceByTrait, ([trait, content]) => [trait, TraitGuidance.make(content)])
  return { findings, incomplete, guidance }
})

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
  value: { ...(location && { location }), reason }
})

/** Index findings from the supplied check result's report, optionally retaining ineligible IDs. */
export const indexFindings = <const A = never>({
  report,
  checkResult,
  ineligible
}: {
  readonly report: Report | undefined
  readonly checkResult: CheckResult
  readonly ineligible?: A
}) => {
  const byId = new Map<FindingId, PinnedAssessment<Violation> | A>()
  if (report === undefined) return byId
  const eligible = dismissible(checkResult)
  for (const { path, violation } of Finding.violations(report)) {
    const target = eligible(path, violation.trait)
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
  `applicability ${applicability}${adherence === undefined ? "" : `, adherence ${adherence}`}`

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
      const range =
        location === undefined
          ? undefined
          : yield* pipe(location, S.encodeEffect(PositionRange.PositionRangeFromString))
      const at = `${path}${range === undefined ? "" : `:${range}`}`
      lines.push(`  ${at}  review ${reason === "applicability" ? "subject" : "assertion"}  ${renderScores(scores)}`)
    }
  }
  return Array.join(lines, "\n")
})
