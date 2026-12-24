import { and, eq, sql } from "drizzle-orm"
import { Array, Effect, Option, pipe } from "effect"

import * as Assessment from "./Assessment/index.ts"
import * as Database from "./Database/index.ts"
import type { FilePin, ResolvedFile } from "./Input/index.ts"
import type { Threshold } from "./schema/index.ts"
import { SegmentRow, T } from "./Tables/index.ts"
import type { Trait } from "./Trait/index.ts"
import type { DecisionModel } from "./TraitsConfig/ModelConfig.ts"

interface AssessmentTarget {
  readonly model: DecisionModel
  readonly file: FilePin
}

/** A readable assessment always has at least one segment, even when incomplete. */
interface SavedAssessment {
  readonly assessment: Assessment.Assessment
  readonly complete: boolean
}

export interface TraitUpdate {
  /** The trait definition used for this assessment and the pin identifying the version of its criteria. */
  readonly resolved: ResolvedFile<Trait>
  /** New results replace saved segments at the same locations. A final write may leave this empty. */
  readonly segments: ReadonlyArray<Assessment.SegmentAssessment>
  /** True marks the assessment complete. False preserves any existing completion flag. */
  readonly complete: boolean
}

// One unreadable segment invalidates the whole assessment, including its completion flag.
const readSegments = (rows: ReadonlyArray<T.segments["$inferSelect"]>, threshold: Threshold.Threshold) => {
  const segments: Array<Assessment.SegmentAssessment> = []
  for (const row of rows) {
    const segment = SegmentRow.toAssessment(row)
    if (segment === undefined) return undefined
    if (Assessment.isDismissalValid(threshold, segment)) {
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
  target: {
    model,
    file: { path, digest }
  },
  threshold,
  traits
}: {
  readonly target: AssessmentTarget
  readonly threshold: Threshold.Threshold
  readonly traits: ReadonlyArray<ResolvedFile<Trait>>
}) {
  const pins = Array.map(traits, ({ pin }) => [pin.path, pin.digest])
  if (pins.length === 0) return (): SavedAssessment | "baselined" | undefined => undefined
  const db = yield* Database.Database
  const rows = yield* db.query.assessments
    .findMany({
      where: {
        path,
        fileDigest: digest,
        by: model,
        RAW: (row) => sql`(${row.traitPath}, ${row.criteriaDigest}) IN ${pins}`
      },
      columns: { traitPath: true, criteriaDigest: true, complete: true, baselined: true },
      with: { segments: { orderBy: { startLine: "asc", startColumn: "asc" } } }
    })
    .pipe(Database.attempt)
  return ({ content, pin }: ResolvedFile<Trait>): SavedAssessment | "baselined" | undefined => {
    const row = Array.findFirst(rows, (row) => row.traitPath === pin.path && row.criteriaDigest === pin.digest)
    if (Option.isNone(row)) return undefined
    if (row.value.baselined) return "baselined"
    if (content.prelude !== undefined) return undefined
    const segments = readSegments(row.value.segments, threshold)
    return segments && { complete: row.value.complete, assessment: { segments } }
  }
})

const saveModel = Effect.fnUntraced(function* (model: DecisionModel) {
  const db = yield* Database.Database
  const [row] = yield* db
    .insert(T.models)
    .values(model)
    .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: model })
    .returning({ id: T.models.id })
  return row
})

const assessmentKey = [
  T.assessments.path,
  T.assessments.traitPath,
  T.assessments.model,
  T.assessments.fileDigest,
  T.assessments.criteriaDigest
]

/** Saves newly assessed segments of a file, replacing whatever was saved at the same locations. */
export const record = Effect.fn("AssessmentStore.record")(function* (
  { model, file: { path, digest } }: AssessmentTarget,
  updates: ReadonlyArray<TraitUpdate>
) {
  const db = yield* Database.Database
  yield* Effect.gen(function* () {
    const modelRow = yield* saveModel(model)
    if (modelRow === undefined) return
    const saved = { path, model: modelRow.id, fileDigest: digest }
    yield* Effect.forEach(
      Array.filter(
        updates,
        ({ resolved, segments, complete }) =>
          resolved.content.prelude === undefined && (complete || segments.length > 0)
      ),
      Effect.fnUntraced(function* ({ resolved, segments, complete }) {
        const [row] = yield* db
          .insert(T.assessments)
          .values({ ...saved, traitPath: resolved.pin.path, criteriaDigest: resolved.pin.digest, complete })
          .onConflictDoUpdate({
            target: assessmentKey,
            // A partial save never takes away what another process has already completed.
            set: complete ? { complete } : { path }
          })
          .returning({ id: T.assessments.id })
        if (row === undefined) return
        for (const segment of segments) {
          const columns = SegmentRow.fromAssessment(segment)
          const [previous] = yield* db
            .delete(T.segments)
            .where(
              and(
                eq(T.segments.assessment, row.id),
                sql`${T.segments.startLine} IS ${columns.startLine}`,
                sql`${T.segments.startColumn} IS ${columns.startColumn}`,
                sql`${T.segments.endLine} IS ${columns.endLine}`,
                sql`${T.segments.endColumn} IS ${columns.endColumn}`
              )
            )
            .returning()
          const saved = previous && SegmentRow.toAssessment(previous)
          const dismissed =
            saved?.dismissed !== undefined &&
            saved.scores.applicability === segment.scores.applicability &&
            saved.scores.conformance === segment.scores.conformance
              ? saved.dismissed
              : columns.dismissed
          yield* db.insert(T.segments).values({ assessment: row.id, ...columns, dismissed })
        }
      }),
      { discard: true, concurrency: 1 }
    )
  }).pipe(Database.transaction)
})

/** Passes this version of a file for these versions of the traits' criteria without assessing it, and gives how many were not in the baseline already. Whatever the model has saved for them is kept but no longer read. */
export const baseline = Effect.fn("AssessmentStore.baseline")(function* (
  { model, file: { path, digest } }: AssessmentTarget,
  traits: ReadonlyArray<ResolvedFile<Trait>>
) {
  if (!Array.isReadonlyArrayNonEmpty(traits)) return 0
  const db = yield* Database.Database
  return yield* Effect.gen(function* () {
    const modelRow = yield* saveModel(model)
    if (modelRow === undefined) return 0
    const rows = yield* db
      .insert(T.assessments)
      .values(
        Array.map(traits, ({ pin }) => ({
          path,
          model: modelRow.id,
          fileDigest: digest,
          traitPath: pin.path,
          criteriaDigest: pin.digest,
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
    return rows.length
  }).pipe(Database.transaction)
})

const applyDismissal = (model: DecisionModel, threshold: Threshold.Threshold) =>
  Effect.fnUntraced(function* ({
    file,
    trait,
    value: { location, reason }
  }: Assessment.PinnedAssessment<Assessment.Dismissal>) {
    const db = yield* Database.Database
    const saved = yield* db.query.assessments.findFirst({
      where: {
        path: file.path,
        complete: true,
        traitPath: trait.path,
        fileDigest: file.digest,
        criteriaDigest: trait.digest,
        by: model
      },
      columns: {},
      with: {
        segments: {
          where: {
            startLine: location?.start.line ?? { isNull: true },
            startColumn: location?.start.column ?? { isNull: true },
            endLine: location?.end.line ?? { isNull: true },
            endColumn: location?.end.column ?? { isNull: true }
          },
          limit: 1
        }
      }
    })
    const row = saved?.segments[0]
    if (row === undefined) return false
    const segment = SegmentRow.toAssessment(row)
    if (segment === undefined || !pipe(segment, Assessment.deviates(threshold))) return false
    yield* db.update(T.segments).set({ dismissed: reason }).where(eq(T.segments.id, row.id))
    return true
  })

/** Marks dismissed segments in what is saved, and returns the dismissals that still applied. */
export const dismiss = <A extends { readonly dismissal: Assessment.PinnedAssessment<Assessment.Dismissal> }>({
  model,
  threshold,
  candidates
}: {
  readonly model: DecisionModel
  readonly threshold: Threshold.Threshold
  readonly candidates: ReadonlyArray<A>
}) => {
  const apply = applyDismissal(model, threshold)
  return Effect.filter(candidates, ({ dismissal }) => apply(dismissal), { concurrency: 1 }).pipe(
    Database.transaction,
    Effect.withSpan("AssessmentStore.dismiss")
  )
}
