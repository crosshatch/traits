import * as Array from "effect/Array"
import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"
import { TraitGuidance } from "../Trait/index.ts"
import { FileFindings } from "./FileFindings.ts"
import { suspicions } from "./Finding.ts"
import type { IncompleteCheck } from "./IncompleteCheck.ts"
import type { Report } from "./Report.ts"
import type { Suspicion } from "./Suspicion.ts"

/** The agent needs only open suspicions it can fix, their guidance and unfinished checks. Contradicting traits are not checked, but their guidance is kept. */
export type ReviewInput = typeof ReviewInput.Type
export const ReviewInput = S.Struct({
  files: S.Array(FileFindings),
  guidance: S.Record(WorkspacePath, TraitGuidance)
})

export const fromReport = (report: Report): ReviewInput => {
  const files = new Map<
    WorkspacePath,
    { readonly suspicions: Array<Suspicion>; readonly incomplete: Array<IncompleteCheck> }
  >()
  const file = (path: WorkspacePath) => files.getOrInsertComputed(path, () => ({ suspicions: [], incomplete: [] }))
  const guidance: Record<WorkspacePath, TraitGuidance> = {}
  for (const { path, check } of report.incomplete) {
    file(path).incomplete.push(check)
  }
  const guide = (path: WorkspacePath) => {
    const trait = report.guidance[path]
    if (trait !== undefined) {
      guidance[path] = trait
    }
  }
  for (const { first, second } of report.contradictions ?? []) {
    guide(first)
    guide(second)
  }
  for (const { path, suspicion } of suspicions(report)) {
    file(path).suspicions.push(suspicion)
    guide(suspicion.trait)
  }
  return {
    files: Array.flatMap(Array.fromIterable(files), ([path, { suspicions, incomplete }]): Array<FileFindings> => {
      if (Array.isArrayNonEmpty(suspicions)) {
        return [{ path, suspicions, ...(Array.isArrayNonEmpty(incomplete) && { incomplete }) }]
      }
      return Array.isArrayNonEmpty(incomplete) ? [{ path, incomplete }] : []
    }),
    guidance
  }
}
