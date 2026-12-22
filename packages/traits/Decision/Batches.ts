import { Array, Effect, pipe, Record, Result, type Schema as S, SchemaIssue, Stream } from "effect"
import { type AiError, Decision, DecisionModel } from "effect/ai"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import type { AllowanceError } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import type { DatabaseError } from "../Database/index.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as JsonString from "../util/JsonString.ts"
import { BatchOversizedError } from "./BatchOversizedError.ts"
import { DecisionModelError } from "./DecisionModelError.ts"
import { DecisionPolicy } from "./DecisionPolicy.ts"
import { DecisionSpendError } from "./DecisionSpendError.ts"
import { retryRateLimited } from "./retryRateLimited.ts"

type Decisions = Readonly<Record<string, Exclude<Decision.Any, Decision.Locate>>>
type Entry<D extends Decisions> = readonly [name: string, decision: D[string]]

/** One request's result: each question's outcome, or the request's failure and the questions it carried. */
type Batch<D extends Decisions> = Result.Result<
  Readonly<Record<string, Decision.Outcome<D[string]>>>,
  { readonly questions: ReadonlyArray<string>; readonly error: AiError.AiError | DecisionSpendError }
>

interface Options<Input extends S.Constraint, D extends Decisions> {
  readonly input: Input
  readonly value: Input["Type"]
  readonly decisions: D
}

const weigh = Effect.fnUntraced(function* <Input extends S.Constraint, D extends Decisions>(
  options: Options<Input, D>
) {
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const inputTokens = yield* JsonString.stringifyUnknownEffect(options.value).pipe(Effect.map(counter.count))
  const questions = yield* Effect.forEach(
    Record.keys(options.decisions),
    <K extends string>(name: K) => {
      const entry: Entry<D> = [name, options.decisions[name]]
      return JsonString.stringifyUnknownEffect(Record.fromEntries([entry])).pipe(
        Effect.map((json) => ({ entry, weight: counter.count(json) }))
      )
    },
    { concurrency: "unbounded" }
  )
  return { questions, remaining: policy.maxRequestTokens - inputTokens }
})

/**
 * Ask one funded request and record what it spent. A failure only the user can fix becomes a `DecisionModelError`, which
 * no other request would escape.
 */
const send = Effect.fn("Batches.send")(
  function* <Input extends S.Constraint, D extends Decisions>(options: Options<Input, D>) {
    const allowance = yield* AllowanceStore.AllowanceStore
    const model = yield* DecisionModel.DecisionModel
    yield* allowance.assertAvailable
    const response = yield* model.decideSettled(Decision.make({ input: options.input, decisions: options.decisions }), {
      input: options.value
    })
    const spend = yield* DecisionSpend.fromResponse(response).pipe(
      Effect.mapError((issue) =>
        DecisionSpendError.make({ description: pipe(issue, SchemaIssue.makeFormatterDefault()) })
      )
    )
    yield* allowance.record(spend)
    yield* Effect.annotateCurrentSpan({
      [TelemetryConstants.DecisionsCount]: Record.size(options.decisions),
      [TelemetryConstants.DecisionsRequests]: spend.requests,
      [TelemetryConstants.DecisionsInputTokens]: spend.tokens.input,
      [TelemetryConstants.DecisionsOutputTokens]: spend.tokens.output,
      [TelemetryConstants.DecisionsUnpricedRequests]: spend.unpricedRequests,
      [TelemetryConstants.DecisionsCost]: spend.cost
    })
    return response.outcomes
  },
  retryRateLimited,
  Effect.catchTags({
    AiError: Effect.fnUntraced(function* (error) {
      const config = yield* CurrentTraitsConfig
      return yield* DecisionModelError.fromAiError(error, config.models.decision) ?? error
    })
  })
)

/** Fail when a question exceeds the request limit on its own. `stream` sends such a question in a request of its own. */
export const assertFits = Effect.fn("Batches.assertFits")(function* <Input extends S.Constraint, D extends Decisions>(
  options: Options<Input, D>
) {
  const { questions, remaining } = yield* weigh(options)
  const oversized = Array.flatMap(questions, ({ entry: [name], weight }) => (weight > remaining ? [name] : []))
  if (Array.isArrayNonEmpty(oversized)) return yield* BatchOversizedError.make({ questions: oversized })
})

/**
 * Emit each funded request as it completes. A request that fails emits its failure with the questions it carried, so
 * the answers of other requests are kept. An invalid request of several questions is retried with one of them: if that
 * fails too the whole request has, and otherwise the rest are halved until the rejection is narrowed to single
 * questions.
 */
export const stream = Effect.fn("Batches.stream")(function* <Input extends S.Constraint, D extends Decisions>(
  options: Options<Input, D>
) {
  const allowance = yield* AllowanceStore.AllowanceStore
  const policy = yield* DecisionPolicy

  // Avoid tokenizing unfunded work. An empty batch requires no allowance.
  if (!Record.isEmptyRecord(options.decisions)) yield* allowance.assertAvailable
  const { questions, remaining } = yield* weigh(options)
  const groups = Array.map(
    chunksByWeight(questions, {
      maxItems: policy.maxQuestions,
      maxWeight: Math.max(1, remaining),
      weight: (item) => item.weight
    }),
    Array.map((item) => item.entry)
  )

  type Asked<E = never> = Stream.Stream<
    Batch<D>,
    AllowanceError | DatabaseError | DecisionModelError | E,
    Input["EncodingServices"]
  >

  const request = (entries: ReadonlyArray<Entry<D>>) =>
    send({ ...options, decisions: Record.fromEntries(entries) }).pipe(Effect.map(Result.succeed))

  const ask =
    (narrow: (entries: ReadonlyArray<Entry<D>>) => Asked<AiError.AiError | DecisionSpendError>) =>
    (entries: ReadonlyArray<Entry<D>>): Asked => {
      if (!Array.isReadonlyArrayNonEmpty(entries)) return Stream.empty
      const reject = (error: AiError.AiError | DecisionSpendError): Asked =>
        Stream.succeed(Result.fail({ questions: Array.map(entries, ([name]) => name), error }))
      return Stream.fromEffect(request(entries)).pipe(
        Stream.catchTags({
          AiError: (error) =>
            error.reason._tag === "InvalidRequestError" && entries.length > 1
              ? narrow(entries).pipe(Stream.catchTags({ AiError: reject, DecisionSpendError: reject }))
              : reject(error),
          DecisionSpendError: reject
        })
      )
    }

  const halve = (entries: ReadonlyArray<Entry<D>>): Asked =>
    Stream.fromIterable(Array.splitAt(entries, Math.ceil(entries.length / 2))).pipe(
      Stream.flatMap(ask(halve), { concurrency: "unbounded" })
    )

  const probe = (entries: ReadonlyArray<Entry<D>>) =>
    Stream.fromEffect(request(Array.take(entries, 1))).pipe(Stream.concat(halve(Array.drop(entries, 1))))

  return Stream.fromIterable(groups).pipe(Stream.flatMap(ask(probe), { concurrency: "unbounded" }))
}, Stream.unwrap)

/** Gather every question's outcome, failing with the failure of a request that failed. */
export const collect = Effect.fn("Batches.collect")(function* <D extends Decisions, E, R>(
  batches: Stream.Stream<Batch<D>, E, R>
) {
  const answered = yield* batches.pipe(
    Stream.mapEffect((batch) =>
      batch.pipe(
        Result.mapError(({ error }) => error),
        Effect.fromResult
      )
    ),
    Stream.runCollect
  )
  return Record.fromEntries(Array.flatMap(answered, Record.toEntries)) as {
    readonly [K in keyof D]: Decision.Outcome<D[K]>
  }
})
