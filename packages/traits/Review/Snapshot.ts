import { Array, Record, Schema as S } from "effect"

import { type CheckResult, CheckContext } from "../CheckResult/CheckResult.ts"
import { TraitResult } from "../CheckResult/TraitResult.ts"
import { type Report, ReportResults } from "../Report/index.ts"
import { FilePin, PositionRange, WorkspacePath } from "../schema/index.ts"

const Exclusion = S.Struct({
  path: WorkspacePath,
  trait: WorkspacePath,
  by: TraitResult.cases.Excluded.fields.by
})

export type Snapshot = typeof Snapshot.Type
export const Snapshot = S.Struct({
  checkContext: CheckContext,
  files: S.Array(FilePin.FilePin),
  report: ReportResults,
  excluded: S.Array(Exclusion)
})

export const fromCheckResult = (checkResult: CheckResult, report: Report | undefined): Snapshot => {
  const files: Array<FilePin.FilePin> = []
  const excluded: Array<typeof Exclusion.Type> = []
  for (const [path, file] of Record.toEntries(checkResult.files)) {
    if (file.digest !== undefined) files.push({ path, digest: file.digest })
    for (const { file: source } of checkResult.traits) {
      const outcome = file.traits[source.path]
      if (outcome?._tag === "Excluded") excluded.push({ path, trait: source.path, by: outcome.by })
    }
  }
  return {
    checkContext: CheckContext.make(checkResult),
    files,
    report: { findings: report?.findings ?? [], incomplete: report?.incomplete ?? [] },
    excluded
  }
}

export type SnapshotFilter = typeof SnapshotFilter.Type
export const SnapshotFilter = S.Struct({
  path: WorkspacePath.pipe(S.optionalKey),
  trait: WorkspacePath.pipe(S.optionalKey),
  location: PositionRange.PositionRange.pipe(S.optionalKey)
})

export const filter = (snapshot: Snapshot, { path, trait, location }: SnapshotFilter): Snapshot => {
  if (path === undefined && trait === undefined && location === undefined) return snapshot
  const { checkContext, report, files, excluded } = snapshot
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
            traits: Array.filter(checkContext.traits, ({ file }) => file.path === trait)
          },
    files: path === undefined ? files : Array.filter(files, (file) => file.path === path),
    report: {
      findings: Array.filter(report.findings, matches),
      incomplete: Array.filter(report.incomplete, matches)
    },
    excluded: Array.filter(excluded, matches)
  }
}
