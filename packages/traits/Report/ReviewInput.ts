import { pipe } from "effect"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Number from "effect/Number"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"
import { TraitGuidance } from "../Trait/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { largestFitting } from "../util/largestFitting.ts"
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

const traitsOf = (files: ReadonlyArray<FileFindings>) =>
  new Set(Array.flatMap(files, (file) => Array.map(file.suspicions ?? [], (suspicion) => suspicion.trait)))

const leastConformance = (file: FileFindings) =>
  Array.reduce(file.suspicions ?? [], 1, (least, suspicion) => Math.min(least, suspicion.conformance))

/** The review cut to a budget of characters, since clients withhold or cut the middle of a long reply. Keeps the files with the most certain suspicions, at least one, and the guidance they and the contradictions need. spare is the budget left over. */
export const fit = Effect.fn("ReviewInput.fit")(function* (review: ReviewInput, budget: number) {
  const whole = yield* pipe(review, JsonString.size(ReviewInput))
  if (whole <= budget) {
    return { review, spare: budget - whole }
  }
  const cited = traitsOf(review.files)
  const ranked = Array.sortWith(review.files, leastConformance, Order.Number)
  const take = (count: number): ReviewInput => {
    const files = Array.take(ranked, count)
    const kept = traitsOf(files)
    return { files, guidance: Record.filter(review.guidance, (_, trait) => kept.has(trait) || !cited.has(trait)) }
  }
  const fileSizes = yield* Effect.forEach(ranked, JsonString.size(FileFindings), { concurrency: 1 })
  const guidanceSizes = yield* Effect.all(Record.map(review.guidance, JsonString.size(TraitGuidance)), {
    concurrency: 1
  })
  const count = largestFitting({
    length: ranked.length,
    limit: 1,
    fits: (count) =>
      Number.sumAll(Array.take(fileSizes, count)) +
        Number.sumAll(
          Array.map(Record.keys(take(count).guidance), (trait) => trait.length + (guidanceSizes[trait] ?? 0))
        ) <=
      budget
  })
  return { review: take(Math.max(1, count)), spare: 0 }
})
