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
import insertDismissal from "./sql/insertDismissal.sql"
import insertPasses from "./sql/insertPasses.sql"
import lookupDecisions from "./sql/lookupDecisions.sql"
import saveCriteria from "./sql/saveCriteria.sql"
import saveSegments from "./sql/saveSegments.sql"
import upsertDecisions from "./sql/upsertDecisions.sql"

/** What a model decided of a segment, with the dismissal that passes it when it is suspicious. */
export interface SavedDecision {
  readonly scores: SegmentAssessment.SegmentScores
  /** The agent's explanation for dismissing the segment as a false positive. */
  readonly dismissed?: Reason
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

/** Finds what is saved of segments against traits: a baseline pass, which holds whatever the model decided, or what the model decided, with any dismissal that applies under the threshold. */
export const lookup = Effect.fn("AssessmentStore.lookup")(function* ({
  model,
  threshold,
  segments,
  criteria
}: {
  readonly model: ModelReference
  readonly threshold: Threshold.Threshold
  readonly segments: ReadonlyArray<FilePin.FilePin>
  readonly criteria: ReadonlyArray<Digest.Digest>
}) {
  const saved = new Map<string, SavedDecision | { readonly dismissed: Reason; readonly scores?: never } | "baselined">()
  if (Array.isReadonlyArrayNonEmpty(segments) && Array.isReadonlyArrayNonEmpty(criteria)) {
    const rows = yield* Database.run(lookupDecisions, {
      ...model,
      segments: Array.map(segments, ({ path, digest }) => ({ path, digest })),
      criteria: Array.map(Array.dedupe(criteria), (digest) => ({ digest }))
    })
    for (const { path, segment: digest, criteria, override, reason, ...columns } of rows) {
      const segment = { path, digest }
      if (override !== null && reason === null) {
        saved.set(key(segment, criteria), "baselined")
        continue
      }
      const { conformingProbability, violatingProbability, notApplicableProbability } = columns
      const dismissed = S.is(Reason)(reason) ? reason : undefined
      if (conformingProbability === null || violatingProbability === null || notApplicableProbability === null) {
        // A new model may still need to score a segment dismissed under the old one.
        if (dismissed !== undefined) {
          saved.set(key(segment, criteria), { dismissed })
        }
        continue
      }
      const scores = yield* readScores({ conformingProbability, violatingProbability, notApplicableProbability })
      saved.set(
        key(segment, criteria),
        dismissed !== undefined && pipe({ scores }, SegmentAssessment.isSuspicious(threshold))
          ? { scores, dismissed }
          : { scores }
      )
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

/** Saves what the model decided of each segment, replacing what it decided of the same segment before. Passes and dismissals of those segments are kept. */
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

/** Passes these segments for these versions of criteria without assessing them, and gives how many of the criteria had a segment that was not passed already. An earlier dismissal is kept. */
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
    const added = yield* Database.run(insertPasses, {
      segments: Array.map(segments, ({ path, digest }) => ({ path, digest })),
      criteria: held
    })
    return new Set(Array.map(added, (row) => row.criteria)).size
  }).pipe(Database.transaction)
})

/** Passes a segment the model finds suspicious under the threshold, with the evidence that it is a false positive. Gives whether the dismissal was saved: it is not when the model has decided nothing suspicious of the segment, or the segment is passed already. */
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
