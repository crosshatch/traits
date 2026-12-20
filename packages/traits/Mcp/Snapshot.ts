import { Array, Record, Schema as S } from "effect"

import { type Evaluation, EvaluationContext } from "../EvaluationResult/Evaluation.ts"
import { TraitEvaluation } from "../EvaluationResult/TraitEvaluation.ts"
import { FilePin } from "../Input/FilePin.ts"
import { type Report, ReportResults } from "../Report/Report.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitName } from "../Trait/index.ts"

const Exclusion = S.Struct({
  path: WorkspacePath,
  trait: TraitName,
  by: TraitEvaluation.cases.Excluded.fields.by
})

export type Snapshot = typeof Snapshot.Type
export const Snapshot = S.Struct({
  evaluationContext: EvaluationContext,
  files: S.Array(FilePin),
  report: ReportResults,
  excluded: S.Array(Exclusion)
})

export const fromEvaluation = (evaluation: Evaluation, report: Report | undefined): Snapshot => {
  const files: Array<FilePin> = []
  const excluded: Array<typeof Exclusion.Type> = []
  for (const [path, file] of Record.toEntries(evaluation.files)) {
    if (file.digest !== undefined) files.push({ path, digest: file.digest })
    for (const { file: source, content } of evaluation.traits) {
      const outcome = file.traits[source.path]
      if (outcome?._tag === "Excluded") excluded.push({ path, trait: content.name, by: outcome.by })
    }
  }
  return {
    evaluationContext: EvaluationContext.make(evaluation),
    files,
    report: { findings: report?.findings ?? [], incomplete: report?.incomplete ?? [] },
    excluded
  }
}

export type SnapshotFilter = typeof SnapshotFilter.Type
export const SnapshotFilter = S.Struct({
  path: WorkspacePath.pipe(S.optionalKey),
  trait: TraitName.pipe(S.optionalKey),
  location: PositionRange.PositionRange.pipe(S.optionalKey)
})

export const filter = (snapshot: Snapshot, { path, trait, location }: SnapshotFilter): Snapshot => {
  if (path === undefined && trait === undefined && location === undefined) return snapshot
  const { evaluationContext, report, files, excluded } = snapshot
  const matches = (item: SnapshotFilter) =>
    (path === undefined || item.path === path) &&
    (trait === undefined || item.trait === trait) &&
    (location === undefined || item.location === undefined || PositionRange.overlaps(item.location, location))
  return {
    evaluationContext:
      trait === undefined
        ? evaluationContext
        : {
            ...evaluationContext,
            traits: Array.filter(evaluationContext.traits, ({ content }) => content.name === trait)
          },
    files: path === undefined ? files : Array.filter(files, (file) => file.path === path),
    report: {
      findings: Array.filter(report.findings, matches),
      incomplete: Array.filter(report.incomplete, matches)
    },
    excluded: Array.filter(excluded, matches)
  }
}
