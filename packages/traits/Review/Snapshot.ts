import { Array, Record, Schema as S } from "effect"

import * as Check from "../Check/index.ts"
import { type Report, ReportResults } from "../Report/index.ts"
import { FilePin, PositionRange, WorkspacePath } from "../schema/index.ts"

type Exclusion = typeof Exclusion.Type
const Exclusion = S.Struct({
  path: WorkspacePath,
  trait: WorkspacePath,
  by: Check.ExclusionCause
})

/** The results of the latest successful check, as tools inspect and dismiss against them. */
export type Snapshot = typeof Snapshot.Type
export const Snapshot = S.Struct({
  checkContext: Check.CheckContext,
  files: S.Array(FilePin.FilePin),
  report: ReportResults,
  excluded: S.Array(Exclusion)
})

export const fromCheckResult = (checkResult: Check.CheckResult, report: Report | undefined): Snapshot => {
  const files: Array<FilePin.FilePin> = []
  const excluded: Array<Exclusion> = []
  for (const [path, file] of Record.toEntries(checkResult.files)) {
    if (file.read._tag === "Read") {
      files.push({ path, digest: file.read.digest })
    }
    for (const { pin: source } of checkResult.context.traits) {
      const outcome = file.traits[source.path]
      if (outcome?._tag === "Excluded") {
        excluded.push({ path, trait: source.path, by: outcome.by })
      }
    }
  }
  return {
    checkContext: checkResult.context,
    files,
    report: {
      findings: report?.findings ?? [],
      incomplete: report?.incomplete ?? [],
      ...(report?.contradictions && { contradictions: report.contradictions }),
      ...(report?.incompleteComparisons && { incompleteComparisons: report.incompleteComparisons })
    },
    excluded
  }
}

/** The file, trait and location that narrow a snapshot to matching results. */
export type SnapshotFilter = typeof SnapshotFilter.Type
export const SnapshotFilter = S.Struct({
  path: WorkspacePath.pipe(S.optionalKey),
  trait: WorkspacePath.pipe(S.optionalKey),
  location: PositionRange.PositionRange.pipe(S.optionalKey)
})

export const filter = (snapshot: Snapshot, { path, trait, location }: SnapshotFilter): Snapshot => {
  if (path === undefined && trait === undefined && location === undefined) {
    return snapshot
  }
  const { checkContext, report, files, excluded } = snapshot
  const contradictions = Array.filter(
    report.contradictions ?? [],
    ({ first, second }) => trait === undefined || first === trait || second === trait
  )
  const matches = (item: SnapshotFilter) =>
    (path === undefined || item.path === path) &&
    (trait === undefined || item.trait === trait) &&
    (location === undefined || item.location === undefined || PositionRange.overlaps(item.location, location))
  return {
    checkContext:
      trait === undefined
        ? checkContext
        : {
            ...checkContext,
            traits: Array.filter(checkContext.traits, ({ pin }) => pin.path === trait)
          },
    files: path === undefined ? files : Array.filter(files, (file) => file.path === path),
    report: {
      ...(Array.isArrayNonEmpty(contradictions) && { contradictions }),
      ...(report.incompleteComparisons && { incompleteComparisons: report.incompleteComparisons }),
      findings: Array.filter(report.findings, matches),
      incomplete: Array.filter(report.incomplete, ({ path, check }) => matches({ path, trait: check.trait }))
    },
    excluded: Array.filter(excluded, matches)
  }
}
