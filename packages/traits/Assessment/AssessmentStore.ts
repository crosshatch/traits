import { and, eq, or, sql } from "drizzle-orm"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import * as Database from "../Database/index.ts"
import type { ModelReference } from "../Provider/index.ts"
import type { FilePin, ResolvedFile, Threshold } from "../schema/index.ts"
import { SegmentRow, T } from "../Tables/index.ts"
import type { Trait } from "../Trait/index.ts"
import * as SqlUtil from "../util/SqlUtil.ts"
import type { Assessment } from "./Assessment.ts"
import { isDismissalValid, type SegmentAssessment } from "./SegmentAssessment.ts"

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
const readSegments = (rows: ReadonlyArray<T.segments["$inferSelect"]>, threshold: Threshold.Threshold) => {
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

/** Finds what is saved for a file at its current version: a baseline pass, or what the model assessed, read under the threshold. Only a baseline pass is ever saved for a trait with a prelude. */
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
  const db = yield* Database.Database
  const rows = yield* db.query.assessments
    .findMany({
      where: {
        path: target.file.path,
        fileDigest: target.file.digest,
        by: target.model,
        criteriaDigest: { in: digests }
      },
      columns: { criteriaDigest: true, complete: true, baselined: true },
      with: { segments: { orderBy: { startLine: "asc", startColumn: "asc" } } }
    })
    .pipe(Database.attempt)
  const byCriteria = new Map(Array.map(rows, (row) => [row.criteriaDigest, row] as const))
  return (resolvedFile: ResolvedFile.ResolvedFile<Trait>): SavedAssessment | "baselined" | undefined => {
    const row = byCriteria.get(resolvedFile.pin.digest)
    if (row === undefined) {
      return undefined
    }
    if (row.baselined) {
      return "baselined"
    }
    if (resolvedFile.content.prelude !== undefined) {
      return undefined
    }
    const segments = readSegments(row.segments, threshold)
    return segments && { complete: row.complete, assessment: { segments } }
  }
})

const assessmentKey = [T.assessments.path, T.assessments.model, T.assessments.fileDigest, T.assessments.criteriaDigest]

/** Saves newly assessed segments of a file, replacing whatever was saved at the same locations. */
export const record = Effect.fn("AssessmentStore.record")(function* (
  { model, file }: AssessmentTarget,
  updates: ReadonlyArray<TraitUpdate>
) {
  const db = yield* Database.Database
  yield* Effect.gen(function* () {
    const modelRow = yield* Database.saveModel(model)
    if (modelRow === undefined) {
      return
    }
    const saved = { path: file.path, model: modelRow.id, fileDigest: file.digest }
    const tracked = Array.filter(
      updates,
      (update) =>
        update.resolved.content.prelude === undefined &&
        (update.complete || Array.isReadonlyArrayNonEmpty(update.segments))
    )
    if (!Array.isReadonlyArrayNonEmpty(tracked)) {
      return
    }
    const rows = yield* db
      .insert(T.assessments)
      .values(
        Array.map(tracked, ({ resolved, complete }) => ({ ...saved, criteriaDigest: resolved.pin.digest, complete }))
      )
      .onConflictDoUpdate({
        target: assessmentKey,
        // A partial save never takes away what another process has already completed.
        set: { complete: sql`${T.assessments.complete} OR ${SqlUtil.excluded(T.assessments.complete)}` }
      })
      .returning({ id: T.assessments.id, criteriaDigest: T.assessments.criteriaDigest })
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
    for (const chunk of Array.chunksOf([...replacements.values()], 400)) {
      const deleted = yield* db
        .delete(T.segments)
        .where(
          or(
            ...Array.map(chunk, ({ row }) =>
              and(
                eq(T.segments.assessment, row.assessment),
                sql`${T.segments.startLine} IS ${row.startLine}`,
                sql`${T.segments.startColumn} IS ${row.startColumn}`,
                sql`${T.segments.endLine} IS ${row.endLine}`,
                sql`${T.segments.endColumn} IS ${row.endColumn}`
              )
            )
          )
        )
        .returning()
      const previous = new Map<string, SegmentAssessment | undefined>()
      for (const row of deleted) {
        const key = SegmentRow.locationKey(row)
        if (!previous.has(key)) {
          previous.set(key, SegmentRow.toAssessment(row))
        }
      }
      yield* db.insert(T.segments).values(
        Array.map(chunk, ({ row, segment }) => {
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
      )
    }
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
  const db = yield* Database.Database
  return yield* Effect.gen(function* () {
    const modelRow = yield* Database.saveModel(model)
    if (modelRow === undefined) {
      return 0
    }
    return yield* db
      .insert(T.assessments)
      .values(
        Array.map(traits, (trait) => ({
          path: file.path,
          model: modelRow.id,
          fileDigest: file.digest,
          criteriaDigest: trait.pin.digest,
          complete: false,
          baselined: true
        }))
      )
      .onConflictDoUpdate({
        target: assessmentKey,
        set: { baselined: true },
        setWhere: eq(T.assessments.baselined, false)
      })
      .returning({ id: T.assessments.id })
      .pipe(Effect.map((rows) => rows.length))
  }).pipe(Database.transaction)
})
