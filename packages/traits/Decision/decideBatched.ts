import { Array, Effect, Record, type Schema as S } from "effect"
import { type AiError, Decision, DecisionModel } from "effect/ai"

import * as DecisionSpend from "../Budget/DecisionSpend.ts"
import { type BudgetExhausted, CurrentBudget } from "../Budget/index.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as JsonString from "../util/JsonString.ts"
import { DecisionModelError } from "./DecisionModelError.ts"
import { DecisionPolicy } from "./DecisionPolicy.ts"

/**
 * Answers any number of decisions about one input, in as few requests as the policy allows.
 * Each decision is sent once. A request the provider rejects as invalid is halved and retried.
 */
export const decideBatched = Effect.fn("Decision.decideBatched")(function* <
  Input extends S.Constraint,
  Decisions extends Readonly<Record<string, Exclude<Decision.Any, Decision.Locate>>>,
  E = never
>(options: {
  readonly input: Input
  readonly value: Input["Type"]
  readonly decisions: Decisions
  readonly onOversized?: () => E
}) {
  const budget = yield* CurrentBudget
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const config = yield* CurrentTraitsConfig
  const model = yield* DecisionModel.DecisionModel

  type Entry = readonly [name: string, decision: Exclude<Decision.Any, Decision.Locate>]
  type Answered = {
    readonly outcomes: Readonly<Record<string, Decision.Outcome<Exclude<Decision.Any, Decision.Locate>>>>
    readonly spend: DecisionSpend.DecisionSpend
  }

  const ask = (
    entries: ReadonlyArray<Entry>
  ): Effect.Effect<
    ReadonlyArray<Answered>,
    BudgetExhausted | DecisionModelError | AiError.AiError,
    Input["EncodingServices"]
  > =>
    Effect.gen(function* () {
      if (!Array.isReadonlyArrayNonEmpty(entries)) return []
      // Recheck at dispatch, including when an invalid request is split and retried.
      yield* budget.check
      return yield* model
        .decideSettled(Decision.make({ input: options.input, decisions: Record.fromEntries(entries) }), {
          input: options.value
        })
        .pipe(
          Effect.map((response) => ({
            outcomes: response.outcomes,
            spend: DecisionSpend.fromResponse(response)
          })),
          Effect.tap(({ spend }) => budget.charge(spend)),
          Effect.map(Array.of),
          Effect.catchTag("AiError", (error) => {
            const rejected = DecisionModelError.fromAiError(error, config.models.decision)
            if (rejected !== undefined) return rejected
            if (error.reason._tag !== "InvalidRequestError" || entries.length === 1) return error
            const halves = Array.splitAt(entries, Math.ceil(entries.length / 2))
            return Effect.forEach(halves, ask, { concurrency: "unbounded" }).pipe(Effect.map(Array.flatten))
          })
        )
    })

  // Avoid tokenizing unfunded work. An empty batch requires no budget.
  if (!Record.isEmptyRecord(options.decisions)) yield* budget.check
  const inputTokens = yield* JsonString.stringifyUnknownEffect(options.value).pipe(Effect.map(counter.count))
  const weighed = yield* Effect.forEach(
    Record.toEntries(options.decisions),
    (entry) =>
      JsonString.stringifyUnknownEffect(Record.fromEntries([entry])).pipe(
        Effect.map((json) => ({ entry, weight: counter.count(json) }))
      ),
    { concurrency: "unbounded" }
  )
  const remaining = policy.maxRequestTokens - inputTokens
  // Compliance may send an oversized singleton. Callers requiring a strict limit fail before any requests.
  if (options.onOversized !== undefined && Array.some(weighed, ({ weight }) => weight > remaining)) {
    return yield* Effect.fail(options.onOversized())
  }
  const groups = Array.map(
    chunksByWeight(weighed, {
      maxItems: policy.maxQuestions,
      maxWeight: Math.max(1, remaining),
      weight: (item) => item.weight
    }),
    Array.map((item) => item.entry)
  )
  const answered = yield* Effect.forEach(groups, ask, { concurrency: "unbounded" }).pipe(Effect.map(Array.flatten))
  const outcomes = Record.fromEntries(
    Array.flatMap(answered, (part) => Record.toEntries(part.outcomes))
  ) as Decision.Outcomes<Decisions>
  const spend = Array.reduce(answered, DecisionSpend.empty, (total, part) => DecisionSpend.add(total, part.spend))
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.DecisionsCount]: Record.size(options.decisions),
    [TelemetryConstants.DecisionsRequests]: spend.requests,
    [TelemetryConstants.DecisionsInputTokens]: spend.inputTokens,
    [TelemetryConstants.DecisionsOutputTokens]: spend.outputTokens,
    [TelemetryConstants.DecisionsUnpricedRequests]: spend.unpricedRequests,
    [TelemetryConstants.DecisionsCost]: spend.cost
  })
  return { outcomes, spend }
})
