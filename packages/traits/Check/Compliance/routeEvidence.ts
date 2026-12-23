import { Array, Effect, Option, Record, Result, Stream } from "effect"
import type { Decision } from "effect/ai"

import { IncompleteAssessmentReason } from "../../Assessment/IncompleteAssessmentReason.ts"
import * as Replay from "../../Retrieval/Replay.ts"
import type { RetrievalObservation } from "../../Retrieval/RetrievalObservation.ts"
import type { RetrievalRequest } from "../../Retrieval/RetrievalRequest.ts"
import { classify, type ClassificationInput, unanswered } from "./classify.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"
import type { ReplayEntry } from "./EvidenceCache.ts"
import * as Routing from "./EvidenceRouting.ts"

const unavailable = (reason: "Unsupported" | "Unresolved" | "Truncated") =>
  Result.fail(IncompleteAssessmentReason.cases.EvidenceUnavailable.make({ reason }))

const ask = Effect.fnUntraced(function* <Label extends string>(
  input: ClassificationInput,
  decisions: Record<string, Decision.Classify<Label>>
) {
  if (Record.isEmptyRecord(decisions)) return {}
  const batches = yield* Stream.runCollect(classify(input, decisions))
  return Record.fromEntries(Array.flatMap(batches, Record.toEntries))
})

/** Route only successful initial answers. Intermediate judgments never reach progress or storage. */
export const routeEvidence = Effect.fn("Check.routeEvidence")(function* (
  input: ClassificationInput,
  targets: ReadonlyMap<string, Routing.EvidenceTarget>,
  initial: Readonly<Record<string, ComplianceDecision.ComplianceOutcome>>,
  entries: ReadonlyMap<string, ReplayEntry>,
  mandatory: ReadonlyMap<string, ReadonlyArray<RetrievalRequest>>
) {
  const routing = yield* Routing.EvidenceRouting
  if (routing === undefined) return initial
  const outcomes = { ...initial }
  const demand: Record<string, Routing.EvidenceDemand> = {}
  const strategies: Record<string, Routing.EvidenceStrategy> = {}
  const plans = new Map<string, ReadonlyArray<RetrievalRequest>>()
  for (const [name, outcome] of Record.toEntries(initial)) {
    const target = targets.get(name)
    if (target === undefined || Result.isFailure(outcome)) continue
    const required = mandatory.get(name)
    const { "not-applicable": notApplicable } = outcome.success.probabilities
    if (required !== undefined && required.length > 0) plans.set(name, required)
    else if (notApplicable < Routing.skipThreshold) demand[name] = Routing.demand(target)
  }
  const needs = yield* ask(input, demand)
  for (const name of Record.keys(demand)) {
    const answer = needs[name] ?? Result.fail(unanswered)
    const target = targets.get(name)
    if (Result.isFailure(answer)) outcomes[name] = Result.fail(answer.failure)
    else if (answer.success.label === "ambiguous")
      outcomes[name] = Result.fail(IncompleteAssessmentReason.cases.AmbiguousTrait.make({}))
    else if (answer.success.label === "workspace" && target !== undefined) strategies[name] = Routing.strategy(target)
  }
  const choices = yield* ask(input, strategies)
  for (const name of Record.keys(strategies)) {
    const answer = choices[name] ?? Result.fail(unanswered)
    const target = targets.get(name)
    if (Result.isFailure(answer)) outcomes[name] = Result.fail(answer.failure)
    else if (target !== undefined) {
      const request = Routing.request(target.segment, answer.success.label)
      if (request === undefined) outcomes[name] = unavailable("Unsupported")
      else plans.set(name, [request])
    }
  }
  const evidenceByName = new Map<string, ReadonlyArray<RetrievalObservation>>()
  for (const [name, entry] of entries) {
    if (entry.refreshed !== undefined) evidenceByName.set(name, entry.refreshed)
  }
  for (const [name, plan] of plans) {
    const observations = yield* routing.replay(plan)
    evidenceByName.set(name, observations)
  }
  const reassess: Record<string, ComplianceDecision.ComplianceDecision> = {}
  for (const [name, observations] of evidenceByName) {
    const target = targets.get(name)
    if (target === undefined) continue
    const failure = Array.findFirst(
      Array.map(observations, ({ outcome }) => outcome),
      (outcome) => outcome._tag !== "Complete"
    )
    if (Option.isSome(failure)) {
      outcomes[name] = unavailable(failure.value._tag)
      continue
    }
    const evidence = yield* Replay.renderEvidence(observations)
    const { prepared, id } = target
    const enrichment = prepared.enrichment === undefined ? evidence : `${prepared.enrichment}\n${evidence}`
    reassess[name] = ComplianceDecision.make({ ...prepared, enrichment }, id)
  }
  const revised = yield* ask(input, reassess)
  for (const name of Record.keys(reassess)) outcomes[name] = revised[name] ?? Result.fail(unanswered)
  for (const [name, outcome] of Record.toEntries(outcomes)) {
    const entry = entries.get(name)
    if (entry === undefined || Result.isFailure(outcome)) continue
    const answer = yield* entry.save(evidenceByName.get(name) ?? [], outcome.success)
    outcomes[name] = Result.succeed(answer)
  }
  return outcomes
})
