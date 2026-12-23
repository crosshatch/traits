import { Array, Effect, Option, Schema as S } from "effect"
import { Digest as Crypto } from "effect/crypto"

import { SegmentScores, scoresFromProbabilities, verdict } from "../../Assessment/SegmentAssessment.ts"
import type { DatabaseError } from "../../Database/index.ts"
import { assessmentKey, type RetrievalObservation, RetrievalRequest } from "../../Retrieval/index.ts"
import * as ReplayStore from "../../Retrieval/ReplayStore.ts"
import { Digest, FilePin, OffsetRange } from "../../schema/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import { CurrentTraitsConfig, DecisionModel } from "../../TraitsConfig/index.ts"
import type { ClassificationInput } from "./classify.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"
import * as Routing from "./EvidenceRouting.ts"

export interface ReplayEntry {
  readonly cached?: ComplianceDecision.ComplianceAnswer
  readonly refreshed?: ReadonlyArray<RetrievalObservation>
  readonly save: (
    observations: ReadonlyArray<RetrievalObservation>,
    answer: ComplianceDecision.ComplianceAnswer
  ) => Effect.Effect<ComplianceDecision.ComplianceAnswer, S.SchemaError | DatabaseError>
}

const policyDigest = Digest.fromJson(
  S.Struct({
    model: DecisionModel,
    mandatory: S.Array(RetrievalRequest),
    instructions: S.Array(S.Json),
    skipThreshold: S.Finite
  })
)
const samePlan = S.toEquivalence(S.Array(RetrievalRequest))
const selectorDigest = Digest.fromJson(
  S.Struct({
    source: FilePin.FilePin,
    criteria: FilePin.FilePin,
    segment: OffsetRange.OffsetRange,
    policy: Digest.Digest,
    neighbors: S.Array(Digest.Digest)
  })
)

/** Locate a saved plan by stable inputs. Only its refreshed evidence can authorize reuse. */
export const make = Effect.fn("EvidenceCache.make")(function* (replay: Routing.EvidenceSession["replay"]) {
  const store = yield* ReplayStore.make()
  const { models, threshold } = yield* CurrentTraitsConfig
  const crypto = yield* Crypto.Digest
  const provideCrypto = Effect.provideService(Crypto.Digest, crypto)
  const contexts = new WeakMap<ClassificationInput, Digest.Digest>()
  const pins = new WeakMap<object, FilePin.FilePin>()
  return Effect.fn("EvidenceCache.open")(function* (
    input: ClassificationInput,
    target: Routing.EvidenceTarget,
    mandatory: ReadonlyArray<RetrievalRequest>
  ): Effect.fn.Return<ReplayEntry, DatabaseError | S.SchemaError> {
    const { prepared, segment, id } = target
    let source = pins.get(segment.input)
    if (source === undefined) {
      source = yield* FilePin.pin(segment.input).pipe(provideCrypto)
      pins.set(segment.input, source)
    }
    const range =
      segment.offsets ??
      (yield* S.decodeEffect(OffsetRange.OffsetRange)({ start: 0, end: segment.input.content.length }))
    const policy = yield* policyDigest({
      model: models.decision,
      mandatory,
      skipThreshold: Routing.skipThreshold,
      instructions: Array.map(
        [
          ComplianceDecision.make(prepared, id),
          ComplianceDecision.make({ ...prepared, enrichment: "" }, id),
          Routing.demand(target),
          Routing.strategy(target)
        ],
        ({ instructions, criteria }) => ({ instructions, criteria })
      )
    }).pipe(provideCrypto)
    // Hash the exact shared input once per pack, including source order and locations.
    let neighbors = contexts.get(input)
    if (neighbors === undefined) {
      neighbors = yield* Digest.fromJson(S.Json)(input).pipe(provideCrypto)
      contexts.set(input, neighbors)
    }
    const base = { source, segment: range, criteria: prepared.resolved.pin, policy, neighbors: [neighbors] }
    const selector = yield* selectorDigest(base).pipe(provideCrypto)
    const keyFor = (plan: ReadonlyArray<RetrievalRequest>, observations: ReadonlyArray<RetrievalObservation>) =>
      assessmentKey({ ...base, plan, observations, required: [] }).pipe(provideCrypto)
    const save: ReplayEntry["save"] = Effect.fnUntraced(function* (observations, answer) {
      const scores = yield* S.decodeEffect(SegmentScores)(scoresFromProbabilities(answer.probabilities))
      if (verdict(threshold, { scores })._tag === "Inconclusive") return answer
      const plan = Array.map(observations, ({ request }) => request)
      if (mandatory.length > 0 && !samePlan(mandatory, plan)) return answer
      const key = yield* keyFor(plan, observations)
      if (Option.isNone(key)) return answer
      const location = Segment.location(segment)
      const binding = {
        file: source,
        trait: prepared.resolved.pin,
        model: models.decision,
        ...(location && { location })
      }
      yield* store.record(binding, selector, key.value, plan, {
        label: answer.label,
        probabilities: scores.probabilities
      })
      return { ...answer, assessmentKey: key.value }
    })
    const previous = yield* store.lookup(selector, threshold)
    if (previous === undefined || (mandatory.length > 0 && !samePlan(mandatory, previous.plan))) return { save }
    const observations = previous.plan.length === 0 ? [] : yield* replay(previous.plan)
    const key = yield* keyFor(previous.plan, observations)
    if (Option.isSome(key) && key.value === previous.key) {
      return {
        save,
        cached: {
          ...previous.answer,
          assessmentKey: key.value,
          ...(previous.dismissed && { dismissed: previous.dismissed })
        }
      }
    }
    return { save, refreshed: observations }
  })
})
