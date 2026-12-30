import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as Struct from "effect/Struct"

import {
  type Dismissal,
  IncompleteAssessmentReason,
  type PinnedAssessment,
  renderScores,
  verdict
} from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import { PositionRange, type Reason, WorkspacePath } from "../schema/index.ts"
import { type Trait, TraitGuidance } from "../Trait/index.ts"
import * as Format from "../util/Format.ts"
import * as Finding from "./Finding.ts"
import { FindingIdGenerator } from "./FindingIdGenerator.ts"
import { ReportResults } from "./ReportResults.ts"
import type { FindingId, Suspicion } from "./Suspicion.ts"
import * as Uncertain from "./Uncertain.ts"

/** Each assessed segment appears once. Unfinished checks may also have partial findings. */
export type Report = typeof Report.Type
export const Report = ReportResults.mapFields(
  Struct.assign({
    guidance: S.Record(WorkspacePath, TraitGuidance)
  })
).check(
  S.makeFilter(
    (report) =>
      Array.isReadonlyArrayNonEmpty(report.findings) ||
      Array.isReadonlyArrayNonEmpty(report.incomplete) ||
      report.contradictions !== undefined ||
      report.incompleteComparisons !== undefined,
    {
      identifier: "NonEmptyReport",
      title: "Nonempty report",
      description: "A report has at least one finding, unfinished check or contradiction.",
      message: "A report needs at least one finding, unfinished check or contradiction."
    }
  )
)

/** Collect every assessed segment, including passes and saved dismissals. */
export const make = Effect.fnUntraced(function* ({
  context,
  files: results,
  incompleteComparisons,
  contradictions
}: Check.CheckResult): Effect.fn.Return<Report | undefined, never, FindingIdGenerator> {
  const nextId = yield* FindingIdGenerator
  const findings: Array<Finding.Finding> = []
  const incomplete: Array<Report["incomplete"][number]> = []
  const guidanceByTrait = new Map<WorkspacePath, Trait>()
  for (const [path, file] of Record.toEntries(results)) {
    if (file.read._tag === "Unread") {
      continue
    }
    for (const { pin, content } of context.traits) {
      const trait = pin.path
      const outcome = Record.has(file.traits, trait) ? file.traits[trait] : undefined
      if (outcome === undefined || outcome._tag === "Excluded") {
        continue
      }
      if (outcome._tag === "Incomplete") {
        incomplete.push({ path, check: { trait, reason: outcome.reason } })
      }
      const assessment = Check.assessment(outcome)
      if (assessment === undefined) {
        continue
      }
      const dismissible = Check.isDismissible(outcome, content)
      for (const segment of assessment.segments) {
        const { location, scores } = segment
        const result = verdict(context.threshold, segment)
        findings.push({
          path,
          trait,
          threshold: context.threshold,
          ...(location && { location }),
          scores,
          verdict:
            result._tag === "Suspicion"
              ? Finding.FindingVerdict.cases.Suspicion.make({
                  metadata: {
                    id: nextId(),
                    dismissible
                  }
                })
              : result
        })
        if ((result._tag === "Suspicion" || result._tag === "Uncertain") && !guidanceByTrait.has(trait)) {
          guidanceByTrait.set(trait, content)
        }
      }
    }
  }
  if (
    Array.isReadonlyArrayEmpty(findings) &&
    Array.isReadonlyArrayEmpty(incomplete) &&
    contradictions === undefined &&
    incompleteComparisons === undefined
  ) {
    return undefined
  }
  const contradicting = new Set(
    Array.flatMap(contradictions ?? [], (contradiction) => [contradiction.first, contradiction.second])
  )
  for (const { pin, content } of context.traits) {
    if (contradicting.has(pin.path)) {
      guidanceByTrait.set(pin.path, content)
    }
  }
  return {
    findings,
    incomplete,
    guidance: Record.fromIterableWith(guidanceByTrait, ([trait, content]) => [trait, TraitGuidance.make(content)]),
    ...(incompleteComparisons && { incompleteComparisons }),
    ...(contradictions && { contradictions })
  }
})

export const hasUncertain = (report: Report) =>
  Array.some(report.findings, (finding) => finding.verdict._tag === "Uncertain")

export const needsAttention = (report: Report | undefined): boolean =>
  report !== undefined &&
  (hasIncomplete(report) || hasSuspicions(report) || hasUncertain(report) || report.contradictions !== undefined)

/** The finding supplies the source coordinates. Only the explanation comes from the agent. */
export const pinDismissal = (
  { file, trait, value }: PinnedAssessment<Suspicion>,
  reason: Reason
): PinnedAssessment<Dismissal> => ({
  file,
  trait,
  value: { ...(value.location && { location: value.location }), reason }
})

/** Index findings from the supplied check result's report, optionally retaining ineligible IDs. */
export const indexFindings = <const A = never>({
  report,
  checkResult,
  ineligible
}: {
  readonly report: Report | undefined
  readonly checkResult: Check.CheckResult
  readonly ineligible?: A
}) => {
  const byId = new Map<FindingId, PinnedAssessment<Suspicion> | A>()
  if (report === undefined) {
    return byId
  }
  const eligible = Check.dismissible(checkResult)
  for (const { path, suspicion } of Finding.suspicions(report)) {
    const target = eligible(path, suspicion.trait)
    if (target !== undefined) {
      byId.set(suspicion.metadata.id, { ...target, value: suspicion })
    } else if (ineligible !== undefined) {
      byId.set(suspicion.metadata.id, ineligible)
    }
  }
  return byId
}

/** Whether any check could not finish, so the run cannot vouch for what it left out. */
export const hasIncomplete = (report: Report): boolean =>
  Array.isReadonlyArrayNonEmpty(report.incomplete) || report.incompleteComparisons !== undefined

export const hasSuspicions = (report: Report): boolean =>
  Array.some(report.findings, (finding) => finding.verdict._tag === "Suspicion")

/** Whether any suspicion is from a trait outside every contradiction, so an edit can settle it. */
export const counts = (report: Report | undefined) => {
  const paths = new Set<WorkspacePath>()
  let suspicions = 0
  for (const { path, verdict } of report?.findings ?? []) {
    if (verdict._tag !== "Suspicion") {
      continue
    }
    suspicions++
    paths.add(path)
  }
  return { suspicions, files: paths.size, incomplete: report?.incomplete.length ?? 0 }
}

/** The files with suspicions, each with how many it has. */
export const suspicionsByFile = (report: Report | undefined) => {
  const totals = new Map<WorkspacePath, number>()
  for (const { path, verdict } of report?.findings ?? []) {
    if (verdict._tag === "Suspicion") {
      totals.set(path, (totals.get(path) ?? 0) + 1)
    }
  }
  return Array.map([...totals], ([path, suspicions]) => ({ path, suspicions }))
}

/** Format findings and unfinished checks separately so an incomplete run cannot look clean. */
export const render = Effect.fnUntraced(function* (report: Report) {
  const lines: Array<string> = []
  for (const tag of ["Dismissed", "Suspicion"] as const) {
    for (const finding of report.findings) {
      if (finding.verdict._tag !== tag) {
        continue
      }
      const line = yield* Finding.render(finding)
      lines.push(line)
    }
  }
  for (const { path, check } of report.incomplete) {
    lines.push(`${path}  incomplete  ${check.trait} — ${IncompleteAssessmentReason.render(check.reason)}`)
  }
  for (const [trait, group] of Record.toEntries(Uncertain.fromReport(report) ?? {})) {
    lines.push(
      `${trait}  uncertain  ${Format.pluralize(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`
    )
    if (group.subject !== undefined) {
      lines.push(`  Subject: ${group.subject}`)
    }
    if (group.assertion !== undefined) {
      lines.push(`  Assertion: ${group.assertion}`)
    }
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
