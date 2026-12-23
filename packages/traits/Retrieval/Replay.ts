import { Array, Cache, Effect, Schema as S, String } from "effect"

import type { WorkspacePath } from "../schema/index.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import * as JsonString from "../util/JsonString.ts"
import * as RequestResolver from "./RequestResolver.ts"
import { RetrievalObservation, RetrievalOutcome } from "./RetrievalObservation.ts"
import type { RetrievalRequest } from "./RetrievalRequest.ts"

export type ReplayLimits = typeof ReplayLimits.Type
export const ReplayLimits = S.Struct({
  maxRequests: S.Int.check(S.isGreaterThan(0)),
  maxMatches: S.Int.check(S.isGreaterThan(0)),
  maxTokens: S.Int.check(S.isGreaterThan(0))
})

/** The exact evidence block for reassessment, including request identity and JSON framing. */
export const renderEvidence = JsonString.encodeCompact(S.Array(RetrievalObservation))

/** Share identical queries within one immutable workspace snapshot. Apply the plan budget after lookup. */
export const make = Effect.fn("Retrieval.Replay.make")(function* (
  snapshot: ReadonlyMap<WorkspacePath, string | undefined>,
  limits: ReplayLimits
) {
  const counter = yield* TokenCounter
  const files = new Map(
    Array.map(Array.sort(snapshot.keys(), String.Order), (path) => [path, snapshot.get(path)] as const)
  )
  const lookup = yield* RequestResolver.make(files, limits.maxMatches)
  const cache = yield* Cache.make({ capacity: 512, lookup })
  return Effect.fn("Retrieval.replay")(function* (plan: ReadonlyArray<RetrievalRequest>) {
    const observations: Array<RetrievalObservation> = []
    for (const request of plan) {
      if (observations.length >= limits.maxRequests) {
        observations.push({ request, outcome: RetrievalOutcome.cases.Truncated.make({}) })
        break
      }
      const outcome = yield* Cache.get(cache, request)
      if (outcome._tag === "Complete") {
        const block = yield* renderEvidence([...observations, { request, outcome }])
        if (!counter.fits(block, limits.maxTokens)) {
          observations.push({ request, outcome: RetrievalOutcome.cases.Truncated.make({}) })
          break
        }
      }
      observations.push({ request, outcome })
    }
    return observations
  })
})
