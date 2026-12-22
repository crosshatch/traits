import { and, eq, sql } from "drizzle-orm"
import { Array, Context, Effect, Layer, Option, pipe } from "effect"

import * as Assessment from "./Assessment/Assessment.ts"
import type { Dismissal } from "./Assessment/Dismissal.ts"
import { type SegmentAssessment, violates } from "./Assessment/SegmentAssessment.ts"
import * as Database from "./Database/index.ts"
import type { FilePin, ResolvedFile } from "./Input/index.ts"
import { PositionRange, type Threshold } from "./schema/index.ts"
import { T } from "./Tables/index.ts"
import * as SegmentRow from "./Tables/SegmentRow.ts"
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
  /** The trait definition used for this assessment and the pin identifying its source version. */
  readonly resolved: ResolvedFile<Trait>
  /** New results replace saved segments at the same locations. A final write may leave this empty. */
  readonly segments: ReadonlyArray<SegmentAssessment>
  /** True marks the assessment complete. False preserves any existing completion flag. */
  readonly complete: boolean
}

/**
 * The assessments saved in the checkout's database, segment by segment. A trait with a prelude is never saved, because
 * its evidence can change independently of both digests.
 */
export class AssessmentStore extends Context.Service<
  AssessmentStore,
  {
    /** Finds what the model has saved for a file at its current version, read under the threshold. */
    readonly lookup: (params: {
      readonly target: AssessmentTarget
      readonly threshold: Threshold.Threshold
      readonly traits: ReadonlyArray<ResolvedFile<Trait>>
      readonly locations?: ReadonlyArray<PositionRange.PositionRange | undefined> | undefined
    }) => Effect.Effect<(resolved: ResolvedFile<Trait>) => SavedAssessment | undefined, Database.DatabaseError>
    /** Saves newly assessed segments of a file, replacing whatever was saved at the same locations. */
    readonly record: (
      target: AssessmentTarget,
      updates: ReadonlyArray<TraitUpdate>
    ) => Effect.Effect<void, Database.DatabaseError>
    /** Marks dismissed segments in what is saved, and returns the dismissals that still applied. */
    readonly dismiss: <A extends { readonly dismissal: Assessment.PinnedAssessment<Dismissal> }>(params: {
      readonly model: DecisionModel
      readonly threshold: Threshold.Threshold
      readonly candidates: ReadonlyArray<A>
    }) => Effect.Effect<Array<A>, Database.DatabaseError>
  }
>()("traits/AssessmentStore") {}

export const layer = Effect.gen(function* () {
  const db = yield* Database.Database
  const provideDatabase = Effect.provideService(Database.Database, db)
  // One unreadable segment invalidates the whole assessment, including its completion flag.
  const readSegments = (rows: ReadonlyArray<T.segments["$inferSelect"]>, threshold: Threshold.Threshold) => {
    const segments: Array<SegmentAssessment> = []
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

  const applyDismissal = (model: DecisionModel, threshold: Threshold.Threshold) =>
    Effect.fnUntraced(function* ({ file, trait, value: { location, reason } }: Assessment.PinnedAssessment<Dismissal>) {
      const saved = yield* db.query.assessments.findFirst({
        where: {
          path: file.path,
          complete: true,
          traitPath: trait.path,
          fileDigest: file.digest,
          traitDigest: trait.digest,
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
      if (segment === undefined || !pipe(segment, violates(threshold))) return false
      yield* db.update(T.segments).set({ dismissed: reason }).where(eq(T.segments.id, row.id))
      return true
    })

  return AssessmentStore.of({
    lookup: Effect.fn("AssessmentStore.lookup")(function* ({
      target: {
        model,
        file: { path, digest }
      },
      threshold,
      traits,
      locations
    }) {
      const pins = Array.flatMap(traits, ({ file, content }) =>
        content.prelude === undefined ? [[file.path, file.digest]] : []
      )
      if (pins.length === 0) return () => undefined
      const rows = yield* db.query.assessments
        .findMany({
          where: {
            path,
            fileDigest: digest,
            by: model,
            RAW: (row) => sql`(${row.traitPath}, ${row.traitDigest}) IN ${pins}`
          },
          columns: { traitPath: true, traitDigest: true, complete: true },
          with: { segments: { orderBy: { startLine: "asc", startColumn: "asc" } } }
        })
        .pipe(Database.attempt)
      return ({ content, file }: ResolvedFile<Trait>) => {
        if (content.prelude !== undefined) return undefined
        const row = Array.findFirst(rows, (row) => row.traitPath === file.path && row.traitDigest === file.digest)
        if (Option.isNone(row)) return undefined
        const saved = readSegments(row.value.segments, threshold)
        if (saved === undefined) return undefined
        if (locations === undefined) return { complete: row.value.complete, assessment: { segments: saved } }
        const segments = Array.filter(saved, (segment) =>
          Array.some(locations, (location) => PositionRange.equivalence(location, segment.location))
        )
        if (!Array.isArrayNonEmpty(segments)) return undefined
        return { complete: row.value.complete && segments.length === locations.length, assessment: { segments } }
      }
    }),
    record: Effect.fn("AssessmentStore.record")(function* ({ model, file: { path, digest } }, updates) {
      yield* Effect.gen(function* () {
        const [modelRow] = yield* db
          .insert(T.models)
          .values(model)
          .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: model })
          .returning({ id: T.models.id })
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
              .values({ ...saved, traitPath: resolved.file.path, traitDigest: resolved.file.digest, complete })
              .onConflictDoUpdate({
                target: [
                  T.assessments.path,
                  T.assessments.traitPath,
                  T.assessments.model,
                  T.assessments.fileDigest,
                  T.assessments.traitDigest
                ],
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
                saved.scores.adherence === segment.scores.adherence
                  ? saved.dismissed
                  : columns.dismissed
              yield* db.insert(T.segments).values({ assessment: row.id, ...columns, dismissed })
            }
          }),
          { discard: true, concurrency: 1 }
        )
      }).pipe(Database.transaction)
    }, provideDatabase),
    dismiss: Effect.fn("AssessmentStore.dismiss")(
      ({ model, threshold, candidates }) => {
        const apply = applyDismissal(model, threshold)
        return Effect.filter(candidates, ({ dismissal }) => apply(dismissal), { concurrency: 1 })
      },
      Database.transaction,
      provideDatabase
    )
  })
}).pipe(Layer.effect(AssessmentStore))
