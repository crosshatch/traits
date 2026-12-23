import { desc, eq } from "drizzle-orm"
import { Effect, Equal, Option, Schema as S } from "effect"

import { isDismissalValid, SegmentScores, scoresFromProbabilities, violates } from "../Assessment/index.ts"
import { ComplianceProbabilities } from "../Check/Compliance/ComplianceDecision.ts"
import * as Database from "../Database/index.ts"
import { type Digest, FilePin, PositionRange, Reason, type Threshold } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import { DecisionModel } from "../TraitsConfig/ModelConfig.ts"
import * as JsonString from "../util/JsonString.ts"
import { RetrievalRequest } from "./RetrievalRequest.ts"

const binding = S.Struct({
  file: FilePin.FilePin,
  trait: FilePin.FilePin,
  model: DecisionModel,
  location: PositionRange.PositionRange.pipe(S.optionalKey)
})
const answer = S.Struct({
  label: S.Literals(["compliant", "violation", "not-applicable"]),
  probabilities: ComplianceProbabilities
})
const plan = S.Array(RetrievalRequest)
const reason = S.decodeUnknownOption(Reason)

export const make = Effect.fn("ReplayStore.make")(function* () {
  const db = yield* Database.Database
  const latest = (selector: string) =>
    db
      .select()
      .from(T.retrievals)
      .where(eq(T.retrievals.selector, selector))
      .orderBy(desc(T.retrievals.id))
      .limit(1)
      .pipe(Database.attempt)

  const lookup = Effect.fn("ReplayStore.lookup")(function* (selector: Digest.Digest, threshold: Threshold.Threshold) {
    const [row] = yield* latest(selector)
    if (row === undefined) return
    const requests = yield* Effect.option(JsonString.decode(plan)(row.plan))
    const saved = yield* Effect.option(JsonString.decode(answer)(row.answer))
    if (Option.isNone(requests) || Option.isNone(saved)) return
    const scores = scoresFromProbabilities(saved.value.probabilities)
    if (!S.is(SegmentScores)(scores)) return
    const dismissed = Option.getOrUndefined(reason(row.dismissed))
    return {
      key: row.assessmentKey,
      plan: requests.value,
      answer: saved.value,
      ...(dismissed !== undefined && isDismissalValid(threshold, { scores, dismissed }) && { dismissed })
    }
  })

  const record = Effect.fn("ReplayStore.record")(function* (
    target: typeof binding.Type,
    selector: Digest.Digest,
    assessmentKey: Digest.Digest,
    requests: typeof plan.Type,
    result: typeof answer.Type
  ) {
    const encodedBinding = yield* JsonString.encodeCompact(binding)(target)
    const encodedPlan = yield* JsonString.encodeCompact(plan)(requests)
    const encodedAnswer = yield* JsonString.encodeCompact(answer)({
      label: result.label,
      probabilities: result.probabilities
    })
    yield* db
      .insert(T.retrievals)
      .values({ binding: encodedBinding, selector, assessmentKey, plan: encodedPlan, answer: encodedAnswer })
      .pipe(Database.attempt)
  })

  return { lookup, record }
})

/** Called inside the same write transaction as ordinary dismissals. */
export const dismiss = Effect.fn("ReplayStore.dismiss")(function* (
  db: typeof Database.Database.Service,
  target: typeof binding.Type,
  key: Digest.Digest,
  threshold: Threshold.Threshold,
  dismissed: Reason
) {
  const [row] = yield* db
    .select()
    .from(T.retrievals)
    .where(eq(T.retrievals.assessmentKey, key))
    .orderBy(desc(T.retrievals.id))
    .limit(1)
  if (row === undefined || row.dismissed !== null) return false
  const bound = yield* Effect.option(JsonString.decode(binding)(row.binding))
  if (Option.isNone(bound) || !Equal.equals(bound.value, target)) return false
  const [latest] = yield* db
    .select({ id: T.retrievals.id })
    .from(T.retrievals)
    .where(eq(T.retrievals.selector, row.selector))
    .orderBy(desc(T.retrievals.id))
    .limit(1)
  if (latest?.id !== row.id) return false
  const saved = yield* Effect.option(JsonString.decode(answer)(row.answer))
  if (Option.isNone(saved)) return false
  const scores = scoresFromProbabilities(saved.value.probabilities)
  if (!S.is(SegmentScores)(scores) || !violates(threshold)({ scores })) return false
  yield* db.update(T.retrievals).set({ dismissed }).where(eq(T.retrievals.id, row.id))
  return true
})
