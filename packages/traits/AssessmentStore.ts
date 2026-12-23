import { and, eq, getTableColumns, sql, type SQLWrapper } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Array, Context, Effect, Layer, pipe, Schema as S } from "effect"

import * as Assessment from "./Assessment/index.ts"
import * as Database from "./Database/index.ts"
import type { FilePin, ResolvedFile } from "./Input/index.ts"
import type { Threshold } from "./schema/index.ts"
import { SegmentRow, T } from "./Tables/index.ts"
import type { Trait } from "./Trait/index.ts"
import type { DecisionModel } from "./TraitsConfig/ModelConfig.ts"
import * as JsonString from "./util/JsonString.ts"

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

/** The assessments saved in the checkout's database, segment by segment, except those of traits with a prelude. */
export class AssessmentStore extends Context.Service<
  AssessmentStore,
  {
    /** Finds what the model has saved for a file at its current version, read under the threshold. */
    readonly lookup: (params: {
      readonly target: AssessmentTarget
      readonly threshold: Threshold.Threshold
      readonly traits: ReadonlyArray<ResolvedFile<Trait>>
    }) => Effect.Effect<(resolved: ResolvedFile<Trait>) => SavedAssessment | undefined, Database.DatabaseError>
    /** Saves newly assessed segments of a file, replacing whatever was saved at the same locations. */
    readonly record: (
      target: AssessmentTarget,
      updates: ReadonlyArray<TraitUpdate>
    ) => Effect.Effect<void, Database.DatabaseError>
    /** Marks dismissed segments in what is saved, and returns the dismissals that still applied. */
    readonly dismiss: <A extends { readonly dismissal: Assessment.PinnedAssessment<Assessment.Dismissal> }>(params: {
      readonly model: DecisionModel
      readonly threshold: Threshold.Threshold
      readonly candidates: ReadonlyArray<A>
    }) => Effect.Effect<Array<A>, Database.DatabaseError>
  }
>()("traits/AssessmentStore") {}

const ResultRow = S.Struct({
  traitPath: S.String,
  criteriaDigest: S.String,
  complete: S.Finite,
  ...createSelectSchema(T.segments).fields
})

const { models, assessments, segments } = T
const applicable = sql`(${segments.compliantProbability} + ${segments.violationProbability})`
const applicability = sql`(1.0 * ${applicable} / (${applicable} + ${segments.notApplicableProbability}))`
const adherence = sql`(1.0 * ${segments.compliantProbability} / ${applicable})`

const atLocation = (location: Assessment.Dismissal["location"]) =>
  and(
    sql`${segments.startLine} is ${location?.start.line ?? null}`,
    sql`${segments.startColumn} is ${location?.start.column ?? null}`,
    sql`${segments.endLine} is ${location?.end.line ?? null}`,
    sql`${segments.endColumn} is ${location?.end.column ?? null}`
  )

export const layer = Effect.gen(function* () {
  const { db, batch } = yield* Database.Sqlite.resolve
  const modelId = ({ provider, model }: DecisionModel) =>
    db
      .select({ id: models.id })
      .from(models)
      .where(and(eq(models.provider, provider), eq(models.model, model)))
  const forFile = ({ file, model }: AssessmentTarget) =>
    and(eq(assessments.model, modelId(model)), eq(assessments.path, file.path), eq(assessments.fileDigest, file.digest))
  const assessmentId = (target: AssessmentTarget, trait: FilePin, completed = false) =>
    db
      .select({ id: assessments.id })
      .from(assessments)
      .where(
        and(
          forFile(target),
          eq(assessments.traitPath, trait.path),
          eq(assessments.criteriaDigest, trait.digest),
          completed ? eq(assessments.complete, true) : undefined
        )
      )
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

  return AssessmentStore.of({
    lookup: Effect.fn("AssessmentStore.lookup")(function* ({ target: { model, file }, threshold, traits }) {
      const pins = Array.flatMap(traits, ({ pin, content }) =>
        content.prelude === undefined ? [[pin.path, pin.digest]] : []
      )
      if (pins.length === 0) return () => undefined
      const encoded = yield* JsonString.stringifyUnknownEffect(pins).pipe(Effect.mapError(Database.Sqlite.error))
      const [rows] = yield* batch([
        db
          .select({
            traitPath: assessments.traitPath,
            criteriaDigest: assessments.criteriaDigest,
            complete: assessments.complete,
            ...getTableColumns(segments)
          })
          .from(assessments)
          .innerJoin(segments, eq(segments.assessment, assessments.id))
          .where(
            and(
              forFile({ file, model }),
              sql`(${assessments.traitPath}, ${assessments.criteriaDigest}) in (select value ->> 0, value ->> 1 from json_each(${encoded}))`
            )
          )
          .orderBy(assessments.id, segments.startLine, segments.startColumn)
      ])
      const valid = yield* pipe(
        rows,
        S.decodeUnknownEffect(S.Array(ResultRow)),
        Effect.mapError((cause) => Database.DatabaseError.make({ reason: { _tag: "InvalidData", cause } }))
      )
      return ({ content, pin }: ResolvedFile<Trait>) => {
        if (content.prelude !== undefined) return undefined
        const matching = Array.filter(valid, (row) => row.traitPath === pin.path && row.criteriaDigest === pin.digest)
        const segments = readSegments(matching, threshold)
        return segments && { complete: matching[0]?.complete === 1, assessment: { segments } }
      }
    }),
    record: Effect.fn("AssessmentStore.record")(function* ({ model, file }, updates) {
      const writes: Array<SQLWrapper> = []
      for (const { resolved, complete, segments: updatesForTrait } of updates) {
        if (resolved.content.prelude !== undefined || (!complete && updatesForTrait.length === 0)) continue
        if (writes.length === 0)
          writes.push(db.insert(models).values({ provider: model.provider, model: model.model }).onConflictDoNothing())
        const { pin } = resolved
        writes.push(
          db
            .insert(assessments)
            .values({
              model: sql`${modelId(model)}`,
              path: file.path,
              fileDigest: file.digest,
              traitPath: pin.path,
              criteriaDigest: pin.digest,
              complete
            })
            .onConflictDoUpdate({
              target: [
                assessments.path,
                assessments.traitPath,
                assessments.model,
                assessments.fileDigest,
                assessments.criteriaDigest
              ],
              set: { complete: sql`max(${assessments.complete},excluded.complete)` }
            })
        )
        const assessment = assessmentId({ model, file }, pin)
        for (const segment of updatesForTrait) {
          const row = SegmentRow.fromAssessment(segment)
          // SQLite considers null coordinates distinct in a unique index. Match the existing row by ID instead.
          const existing = db
            .select({ id: segments.id })
            .from(segments)
            .where(and(eq(segments.assessment, assessment), atLocation(segment.location)))
          writes.push(
            db
              .insert(segments)
              .values({ ...row, id: sql`${existing}`, assessment: sql`${assessment}` })
              .onConflictDoUpdate({
                target: segments.id,
                set: {
                  ...row,
                  dismissed: sql`case when ${applicability} = ${segment.scores.applicability} and ${adherence} is ${segment.scores.adherence ?? null} and ${segments.dismissed} is not null then ${segments.dismissed} else excluded.dismissed end`
                }
              })
          )
        }
      }
      if (writes.length > 0) yield* batch(writes)
    }),
    dismiss: ({ model, threshold: [lower, upper], candidates }) =>
      batch(
        Array.map(candidates, ({ dismissal: { file, trait, value } }) =>
          db
            .update(segments)
            .set({ dismissed: value.reason })
            .where(
              and(
                eq(segments.assessment, assessmentId({ file, model }, trait, true)),
                atLocation(value.location),
                sql`${segments.dismissed} is null`,
                sql`${segments.compliantProbability} between 0 and 1`,
                sql`${segments.violationProbability} between 0 and 1`,
                sql`${segments.notApplicableProbability} between 0 and 1`,
                // Mirror Threshold.classify's tolerance in the conditional write.
                sql`${upper} - ${applicability} <= ${2 * Number.EPSILON * upper}`,
                sql`${lower} - ${adherence} > ${2 * Number.EPSILON * lower}`
              )
            )
            .returning({ id: segments.id })
        )
      ).pipe(Effect.map((results) => Array.filter(candidates, (_, index) => results[index]?.length === 1)))
  })
}).pipe(Layer.effect(AssessmentStore))
