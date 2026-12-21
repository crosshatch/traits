import { Array, Effect, pipe, Record, type Schema as S, SchemaIssue, Stream } from "effect"
import { AiError, Decision, DecisionModel } from "effect/ai"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import type { AllowanceError } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import type { DatabaseError } from "../Database/index.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as JsonString from "../util/JsonString.ts"
import { DecisionModelError } from "./DecisionModelError.ts"
import { DecisionPolicy } from "./DecisionPolicy.ts"
import { retryRateLimited } from "./retryRateLimited.ts"

type Decisions = Readonly<Record<string, Exclude<Decision.Any, Decision.Locate>>>
type Entry<D extends Decisions> = readonly [name: string, decision: D[string]]

interface DecideBatchedOptions<Input extends S.Constraint, D extends Decisions, E> {
  readonly input: Input
  readonly value: Input["Type"]
  readonly decisions: D
  readonly onOversized?: () => E
}

interface Batch<D extends Decisions> {
  readonly outcomes: Readonly<Record<string, Decision.Outcome<D[string]>>>
  readonly spend: DecisionSpend.DecisionSpend
}

const invalidSpend = (method: "fromResponse" | "add") => (issue: SchemaIssue.Issue) =>
  AiError.make({
    module: "DecisionSpend",
    method,
    reason: AiError.InvalidResponseError.make({
      description: pipe(issue, SchemaIssue.makeFormatterDefault())
    })
  })

/** Emit each funded request as it completes, including the halves of a rejected request. */
export const streamBatches = <Input extends S.Constraint, D extends Decisions, E = never>(
  options: DecideBatchedOptions<Input, D, E>
) =>
  Effect.gen(function* () {
    const allowance = yield* AllowanceStore.AllowanceStore
    const policy = yield* DecisionPolicy
    const counter = yield* TokenCounter
    const config = yield* CurrentTraitsConfig
    const model = yield* DecisionModel.DecisionModel

    // Avoid tokenizing unfunded work. An empty batch requires no allowance.
    if (!Record.isEmptyRecord(options.decisions)) yield* allowance.assertAvailable
    const inputTokens = yield* JsonString.stringifyUnknownEffect(options.value).pipe(Effect.map(counter.count))
    const weighed = yield* Effect.forEach(
      Record.keys(options.decisions),
      <K extends string>(name: K) => {
        const entry: Entry<D> = [name, options.decisions[name]]
        return JsonString.stringifyUnknownEffect(Record.fromEntries([entry])).pipe(
          Effect.map((json) => ({ entry, weight: counter.count(json) }))
        )
      },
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

    const ask = (
      entries: ReadonlyArray<Entry<D>>
    ): Stream.Stream<
      Batch<D>,
      AllowanceError | DatabaseError | DecisionModelError | AiError.AiError,
      Input["EncodingServices"]
    > => {
      if (!Array.isReadonlyArrayNonEmpty(entries)) return Stream.empty
      const decisions = Record.fromEntries(entries)
      return Effect.gen(function* () {
        yield* allowance.assertAvailable
        const response = yield* model.decideSettled(Decision.make({ input: options.input, decisions }), {
          input: options.value
        })
        const spend = yield* DecisionSpend.fromResponse(response).pipe(Effect.mapError(invalidSpend("fromResponse")))
        yield* allowance.record(spend)
        return { outcomes: response.outcomes, spend }
      }).pipe(
        retryRateLimited,
        Stream.fromEffect,
        Stream.catchTag("AiError", (error) => {
          const rejected = DecisionModelError.fromAiError(error, config.models.decision)
          if (rejected !== undefined) return Stream.fail(rejected)
          if (error.reason._tag !== "InvalidRequestError" || entries.length === 1) return Stream.fail(error)
          const halves = Array.splitAt(entries, Math.ceil(entries.length / 2))
          return Stream.fromIterable(halves).pipe(Stream.flatMap(ask, { concurrency: "unbounded" }))
        })
      )
    }

    return Stream.fromIterable(groups).pipe(Stream.flatMap(ask, { concurrency: "unbounded" }))
  }).pipe(Stream.unwrap)

export const collectBatches = Effect.fn("Decision.decideBatched")(function* <D extends Decisions, E, R>(
  batches: Stream.Stream<Batch<D>, E, R>
) {
  const answered = yield* Stream.runCollect(batches)
  const entries = Array.flatMap(answered, (part) => Record.toEntries(part.outcomes))
  const outcomes = Record.fromEntries(entries) as Decision.Outcomes<D>
  const spend = yield* Effect.reduce(
    answered,
    () => DecisionSpend.DecisionSpend.make({}),
    (total, part) => DecisionSpend.add(total, part.spend)
  ).pipe(Effect.mapError(invalidSpend("add")))
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.DecisionsCount]: Record.size(outcomes),
    [TelemetryConstants.DecisionsRequests]: spend.requests,
    [TelemetryConstants.DecisionsInputTokens]: spend.tokens.input,
    [TelemetryConstants.DecisionsOutputTokens]: spend.tokens.output,
    [TelemetryConstants.DecisionsUnpricedRequests]: spend.unpricedRequests,
    [TelemetryConstants.DecisionsCost]: spend.cost
  })
  return { outcomes, spend }
})

/** Collect all answers for callers that only need the final result. */
export const decideBatched = <Input extends S.Constraint, D extends Decisions, E = never>(
  options: DecideBatchedOptions<Input, D, E>
) => streamBatches(options).pipe(collectBatches)
