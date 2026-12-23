import { Array, Effect, Option, Schema as S } from "effect"

import { FilePin } from "../Input/index.ts"
import { Checks, Digest, OffsetRange } from "../schema/index.ts"
import { RetrievalObservation } from "./RetrievalObservation.ts"
import { RetrievalRequest } from "./RetrievalRequest.ts"

/** The host pins the model, prompts, routing rules and coverage semantics in policy and supplies requirements independently of the plan. */
export type AssessmentKeyInput = typeof AssessmentKeyInput.Type
export const AssessmentKeyInput = S.Struct({
  source: FilePin,
  segment: OffsetRange.OffsetRange,
  criteria: FilePin,
  policy: Digest.Digest,
  neighbors: S.Array(Digest.Digest),
  /** Coverage claims such as literal occurrences or semantic consumers. */
  required: S.Array(S.String.check(Checks.isNonBlankPattern)),
  /** Requests in replay order. An empty plan uses only local context. */
  plan: S.Array(RetrievalRequest),
  observations: S.Array(RetrievalObservation)
})

const sameRequest = S.toEquivalence(RetrievalRequest)
const digest = Digest.fromJson(AssessmentKeyInput)

/** A key identifies a complete replay. None means the host must resolve the gap before reusing an assessment. */
export const assessmentKey = Effect.fn("Retrieval.assessmentKey")(function* (input: AssessmentKeyInput) {
  const { plan, observations, required } = input
  if (plan.length !== observations.length) return Option.none()
  const covered = new Set<string>()
  for (const [index, { request, outcome }] of observations.entries()) {
    const planned = plan[index]
    if (planned === undefined || !sameRequest(planned, request) || outcome._tag !== "Complete") {
      return Option.none()
    }
    covered.add(outcome.question)
  }
  if (!Array.every(required, (question) => covered.has(question))) return Option.none()
  const key = yield* digest(input)
  return Option.some(key)
})
