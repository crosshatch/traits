import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import type { ModelReference } from "../Provider/index.ts"
import type { FilePin, ResolvedFile, Threshold } from "../schema/index.ts"
import type { Trait } from "../Trait/index.ts"
import type { Assessment } from "./Assessment.ts"
import baselineAssessments from "./baselineAssessments.sql"
import deleteSegments from "./deleteSegments.sql"
import insertSegments from "./insertSegments.sql"
import lookupAssessments from "./lookupAssessments.sql"
import { isDismissalValid, type SegmentAssessment } from "./SegmentAssessment.ts"
import * as SegmentRow from "./SegmentRow.ts"
import upsertAssessments from "./upsertAssessments.sql"

interface AssessmentTarget {
  readonly model: ModelReference
  readonly file: FilePin.FilePin
}

/** A readable assessment always has at least one segment, even when incomplete. */
interface SavedAssessment {
  readonly assessment: Assessment
  readonly complete: boolean
}

export interface TraitUpdate {
  /** The trait definition used for this assessment and the pin identifying the version of its criteria. */
  readonly resolved: ResolvedFile.ResolvedFile<Trait>
  /** New results replace saved segments at the same locations. A final write may leave this empty. */
  readonly segments: ReadonlyArray<SegmentAssessment>
  /** True marks the assessment complete. False preserves any existing completion flag. */
  readonly complete: boolean
}

// One unreadable segment invalidates the whole assessment, including its completion flag.
const readSegments = (rows: ReadonlyArray<SegmentRow.SegmentRow>, threshold: Threshold.Threshold) => {
  const segments: Array<SegmentAssessment> = []
  for (const row of rows) {
    const segment = SegmentRow.toAssessment(row)
    if (segment === undefined) {
      return undefined
    }
    if (isDismissalValid(threshold, segment)) {
      segments.push(segment)
    } else {
      const { dismissed: _, ...score } = segment
      segments.push(score)
    }
  }
  return Array.isArrayNonEmpty(segments) ? segments : undefined
}

/** Finds what is saved for a file at its current version: a baseline pass, or what the model assessed, read under the threshold. */
export const lookup = Effect.fn("AssessmentStore.lookup")(function* ({
  target,
  threshold,
  traits
}: {
  readonly target: AssessmentTarget
  readonly threshold: Threshold.Threshold
  readonly traits: ReadonlyArray<ResolvedFile.ResolvedFile<Trait>>
}) {
  const digests = Array.dedupe(Array.map(traits, (trait) => trait.pin.digest))
  if (Array.isReadonlyArrayEmpty(digests)) {
    return (): SavedAssessment | "baselined" | undefined => undefined
  }
  const rows = yield* Database.run(lookupAssessments, {
    path: target.file.path,
    fileDigest: target.file.digest,
    ...target.model,
    digests: Array.map(digests, (digest) => ({ digest }))
  })
  const byCriteria = new Map<
    string,
    { readonly complete: boolean; readonly baselined: boolean; readonly segments: Array<SegmentRow.SegmentRow> }
  >()
  for (const { criteriaDigest, complete, baselined, segment, ...columns } of rows) {
    const saved = byCriteria.get(criteriaDigest) ?? { complete, baselined, segments: [] }
    byCriteria.set(criteriaDigest, saved)
    const { conformingProbability, violatingProbability, notApplicableProbability } = columns
    if (
      segment !== null &&
      conformingProbability !== null &&
      violatingProbability !== null &&
      notApplicableProbability !== null
    ) {
      saved.segments.push({ ...columns, conformingProbability, violatingProbability, notApplicableProbability })
    }
  }
  return (resolvedFile: ResolvedFile.ResolvedFile<Trait>): SavedAssessment | "baselined" | undefined => {
    const row = byCriteria.get(resolvedFile.pin.digest)
    if (row === undefined) {
      return undefined
    }
    if (row.baselined) {
      return "baselined"
    }
    const segments = readSegments(row.segments, threshold)
    return segments && { complete: row.complete, assessment: { segments } }
  }
})

/** Saves newly assessed segments of a file, replacing whatever was saved at the same locations. */
export const record = Effect.fn("AssessmentStore.record")(function* (
  { model, file }: AssessmentTarget,
  updates: ReadonlyArray<TraitUpdate>
) {
  yield* Effect.gen(function* () {
    const { id } = yield* Database.run(saveModel, model)
    const tracked = Array.filter(updates, (update) => update.complete || Array.isReadonlyArrayNonEmpty(update.segments))
    if (!Array.isReadonlyArrayNonEmpty(tracked)) {
      return
    }
    const rows = yield* Database.run(upsertAssessments, {
      path: file.path,
      model: id,
      fileDigest: file.digest,
      rows: Array.map(tracked, ({ resolved, complete }) => ({ criteriaDigest: resolved.pin.digest, complete }))
    })
    const ids = new Map(Array.map(rows, (row) => [row.criteriaDigest, row.id] as const))
    const replacements = new Map(
      Array.flatMap(tracked, (update) => {
        const assessment = ids.get(update.resolved.pin.digest)
        return assessment === undefined
          ? []
          : Array.map(update.segments, (segment) => {
              const row = { assessment, ...SegmentRow.fromAssessment(segment) }
              return [SegmentRow.locationKey(row), { row, segment }] as const
            })
      })
    )
    const replaced = [...replacements.values()]
    if (!Array.isArrayNonEmpty(replaced)) {
      return
    }
    const deleted = yield* Database.run(deleteSegments, {
      locations: Array.map(replaced, ({ row: { assessment, startLine, startColumn, endLine, endColumn } }) => ({
        assessment,
        startLine,
        startColumn,
        endLine,
        endColumn
      }))
    })
    const previous = new Map<string, SegmentAssessment | undefined>()
    for (const row of deleted) {
      const key = SegmentRow.locationKey(row)
      if (!previous.has(key)) {
        previous.set(key, SegmentRow.toAssessment(row))
      }
    }
    yield* Database.run(insertSegments, {
      segments: Array.map(replaced, ({ row, segment }) => {
        const saved = previous.get(SegmentRow.locationKey(row))
        return {
          ...row,
          dismissed:
            saved?.dismissed !== undefined &&
            saved.scores.applicability === segment.scores.applicability &&
            saved.scores.conformance === segment.scores.conformance
              ? saved.dismissed
              : row.dismissed
        }
      })
    })
  }).pipe(Database.transaction)
})

/** Passes this version of a file for these versions of the traits' criteria without assessing it, and gives how many were not in the baseline already. Whatever the model has saved for them is kept but no longer read. */
export const baseline = Effect.fn("AssessmentStore.baseline")(function* (
  { model, file }: AssessmentTarget,
  traits: ReadonlyArray<ResolvedFile.ResolvedFile<Trait>>
) {
  if (!Array.isReadonlyArrayNonEmpty(traits)) {
    return 0
  }
  return yield* Effect.gen(function* () {
    const { id } = yield* Database.run(saveModel, model)
    const rows = yield* Database.run(baselineAssessments, {
      path: file.path,
      model: id,
      fileDigest: file.digest,
      rows: Array.map(traits, (trait) => ({ criteriaDigest: trait.pin.digest }))
    })
    return rows.length
  }).pipe(Database.transaction)
})
