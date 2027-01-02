import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import * as Database from "../Database/index.ts"
import type { ModelReference } from "../Provider/index.ts"
import { type Digest, type FilePin, Reason, type Threshold } from "../schema/index.ts"
import type { ConformanceProbabilities } from "./ConformanceProbabilities.ts"
import * as SegmentAssessment from "./SegmentAssessment.ts"
import findDecision from "./sql/findDecision.sql"
import insertBaselines from "./sql/insertBaselines.sql"
import insertDismissal from "./sql/insertDismissal.sql"
import lookupDecisions from "./sql/lookupDecisions.sql"
import saveCriteria from "./sql/saveCriteria.sql"
import saveSegments from "./sql/saveSegments.sql"
import upsertDecisions from "./sql/upsertDecisions.sql"

/** An override applies to the same segment and criteria across models. */
export type Override = typeof Override.Type
export const Override = S.TaggedUnion({
  Baseline: {},
  Dismissal: { reason: Reason }
})

export interface SavedAssessment {
  readonly scores?: SegmentAssessment.SegmentScores
  readonly override?: Override
}

/** What one model decided of one segment against one version of a trait's criteria. */
export interface DecisionUpdate {
  readonly segment: FilePin.FilePin
  /** Identifies the version of the trait's criteria. */
  readonly criteria: Digest.Digest
  readonly scores: SegmentAssessment.SegmentScores
}

const key = (segment: { readonly path: string; readonly digest: string }, criteria: string) =>
  `${segment.digest}:${criteria}:${segment.path}`

const readOverride = (id: number | null, reason: string | null) => {
  if (id === null) {
    return undefined
  }
  if (reason === null) {
    return Override.cases.Baseline.make({})
  }
  return S.is(Reason)(reason) ? Override.cases.Dismissal.make({ reason }) : undefined
}

const readScores = (row: {
  readonly conformingProbability: number
  readonly violatingProbability: number
  readonly notApplicableProbability: number
}) =>
  SegmentAssessment.scoresFromProbabilities({
    conforming: row.conformingProbability,
    violating: row.violatingProbability,
    "not-applicable": row.notApplicableProbability
  }).pipe(Effect.mapError(Database.invalidData))

const probabilityColumns = (probabilities: ConformanceProbabilities) => ({
  conformingProbability: probabilities.conforming,
  violatingProbability: probabilities.violating,
  notApplicableProbability: probabilities["not-applicable"]
})

/** Look up model-specific scores and model-independent overrides together. */
export const lookup = Effect.fn("AssessmentStore.lookup")(function* ({
  model,
  segments,
  criteria
}: {
  readonly model: ModelReference
  readonly segments: ReadonlyArray<FilePin.FilePin>
  readonly criteria: ReadonlyArray<Digest.Digest>
}) {
  const saved = new Map<string, SavedAssessment>()
  if (Array.isReadonlyArrayNonEmpty(segments) && Array.isReadonlyArrayNonEmpty(criteria)) {
    const rows = yield* Database.run(lookupDecisions, {
      ...model,
      segments: Array.map(segments, ({ path, digest }) => ({ path, digest })),
      criteria: Array.map(Array.dedupe(criteria), (digest) => ({ digest }))
    })
    for (const { path, segment: digest, criteria, override: overrideId, reason, ...columns } of rows) {
      const id = key({ path, digest }, criteria)
      const override = readOverride(overrideId, reason)
      const { conformingProbability, violatingProbability, notApplicableProbability } = columns
      if (conformingProbability === null || violatingProbability === null || notApplicableProbability === null) {
        if (override !== undefined) {
          saved.set(id, { override })
        }
        continue
      }
      const scores = yield* readScores({ conformingProbability, violatingProbability, notApplicableProbability })
      saved.set(id, { scores, ...(override && { override }) })
    }
  }
  return (segment: FilePin.FilePin, criteria: Digest.Digest) => saved.get(key(segment, criteria))
})

const saveIdentities = (
  segments: Array.NonEmptyReadonlyArray<{ readonly path: string; readonly digest: string }>,
  criteria: Array.NonEmptyReadonlyArray<{ readonly digest: string }>
) => Effect.andThen(Database.run(saveSegments, { rows: segments }), Database.run(saveCriteria, { rows: criteria }))

/** Save the pins referenced by decisions and overrides in the caller's transaction. */
export const savePins = (
  rows: Array.NonEmptyReadonlyArray<{ readonly path: string; readonly segment: string; readonly criteria: string }>
) =>
  saveIdentities(
    Array.map(rows, ({ path, segment }) => ({ path, digest: segment })),
    Array.map(rows, (row) => ({ digest: row.criteria }))
  )

/** Saves what the model decided of each segment, replacing what it decided of the same segment before. Existing overrides are kept. */
export const record = Effect.fn("AssessmentStore.record")(function* (
  model: ModelReference,
  updates: ReadonlyArray<DecisionUpdate>
) {
  if (!Array.isReadonlyArrayNonEmpty(updates)) {
    return
  }
  yield* Effect.gen(function* () {
    const { id } = yield* Database.run(Database.ensureModel, model)
    const rows = Array.map(updates, (update) => ({
      path: update.segment.path,
      segment: update.segment.digest,
      criteria: update.criteria,
      ...probabilityColumns(update.scores.probabilities)
    }))
    yield* savePins(rows)
    yield* Database.run(upsertDecisions, { model: id, rows })
  }).pipe(Database.transaction)
})

/** Baseline these segments without assessing them. Count criteria with at least one new override. */
export const baseline = Effect.fn("AssessmentStore.baseline")(function* (
  segments: ReadonlyArray<FilePin.FilePin>,
  criteria: ReadonlyArray<Digest.Digest>
) {
  if (!Array.isReadonlyArrayNonEmpty(segments) || !Array.isReadonlyArrayNonEmpty(criteria)) {
    return 0
  }
  return yield* Effect.gen(function* () {
    const held = Array.map(criteria, (digest) => ({ digest }))
    yield* saveIdentities(segments, held)
    const added = yield* Database.run(insertBaselines, {
      segments: Array.map(segments, ({ path, digest }) => ({ path, digest })),
      criteria: held
    })
    return new Set(Array.map(added, (row) => row.criteria)).size
  }).pipe(Database.transaction)
})

/** Save evidence of a false positive only for a current suspicion without an existing override. */
export const dismiss = Effect.fn("AssessmentStore.dismiss")(function* ({
  model,
  threshold,
  segment,
  criteria,
  reason
}: {
  readonly model: ModelReference
  readonly threshold: Threshold.Threshold
  readonly segment: FilePin.FilePin
  readonly criteria: Digest.Digest
  readonly reason: Reason
}) {
  const saved = yield* Database.run(findDecision, { ...model, path: segment.path, segment: segment.digest, criteria })
  if (saved === null) {
    return false
  }
  const scores = yield* readScores(saved)
  if (!pipe({ scores }, SegmentAssessment.isSuspicious(threshold))) {
    return false
  }
  const inserted = yield* Database.run(insertDismissal, { segment: saved.segment, criteria: saved.criteria, reason })
  return inserted !== null
}, Database.transaction)
