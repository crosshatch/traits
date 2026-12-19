import { Array, Effect, pipe, Record, Schema as S, Struct } from "effect"

import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import { PositionRangeFromString } from "../schema/PositionRange.ts"
import { TraitGuidance, TraitName } from "../Trait/index.ts"
import { formatCount } from "../util/formatCount.ts"
import { FileFindings } from "./FileFindings.ts"
import * as Finding from "./Finding.ts"
import { Inconclusive } from "./Inconclusive.ts"
import { FindingId } from "./Violation.ts"

/** The findings of one run, for a person to read or an agent to fix. */
export type Report = typeof Report.Type
export const Report = S.Struct({
  files: S.Array(FileFindings),
  /** Uncertain subject or assertion scores grouped by trait, for review only. */
  inconclusive: S.Record(TraitName, Inconclusive).check(S.isMinProperties(1)).pipe(S.optionalKey),
  /** Guidance for each violated trait, keyed by trait name. */
  guidance: S.Record(TraitName, TraitGuidance)
})
  .annotate({ description: "The findings of one run, for a person to read or an agent to fix." })
  .check(
    S.makeFilter(({ files, inconclusive }) => files.length > 0 || inconclusive !== undefined, {
      message: "A report needs findings or inconclusive matches."
    })
  )

/** Number all violations for one review, independently of any MCP session IDs. */
export const withFindingIds = (report: Report): Report => {
  let nextId = 1
  return Struct.evolve(report, {
    files: Array.map((file) =>
      file.violations === undefined
        ? file
        : {
            ...file,
            violations: Array.map(file.violations, (violation) => ({ ...violation, id: FindingId.make(nextId++) }))
          }
    )
  })
}

/** Whether any check could not finish, so the run cannot vouch for what it left out. */
export const hasIncomplete = ({ files }: Report): boolean =>
  Array.some(files, ({ incomplete }) => incomplete !== undefined)

export const hasViolations = ({ files }: Report): boolean =>
  Array.some(files, ({ violations }) => violations !== undefined)

/** Count violations, files with violations, and unfinished checks separately. */
export const counts = (report: Report | undefined) => {
  let violations = 0
  let files = 0
  let incomplete = 0
  for (const file of report?.files ?? []) {
    if (file.violations !== undefined) {
      files++
      violations += file.violations.length
    }
    incomplete += file.incomplete?.length ?? 0
  }
  return { violations, files, incomplete }
}

/** Format findings and unfinished checks separately so an incomplete run cannot look clean. */
export const render = Effect.fnUntraced(function* ({ files, inconclusive }: Report) {
  const lines: Array<string> = []
  for (const { path, violations, incomplete } of files) {
    for (const violation of violations ?? []) {
      const line = yield* Finding.render({ path, violation })
      lines.push(line)
    }
    for (const { trait, reason } of incomplete ?? []) {
      lines.push(`${path}  incomplete  ${trait} — ${IncompleteAssessmentReason.render(reason)}`)
    }
  }
  for (const [trait, group] of Record.toEntries(inconclusive ?? {})) {
    lines.push(
      `${trait}  inconclusive  ${formatCount(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`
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
