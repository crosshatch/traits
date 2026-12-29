import { Array, Effect, flow, pipe, Record, Result, Schema as S, SchemaIssue, Stream } from "effect"
import { type AiError, Decision, DecisionModel } from "effect/ai"

import { type AllowanceError, AllowanceStore, Spend } from "../Allowance/index.ts"
import type { DatabaseError } from "../Database/index.ts"
import { ProviderError, retryRateLimited } from "../Provider/index.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import { BatchOversizedError } from "./BatchOversizedError.ts"
import { DecisionPolicy } from "./DecisionPolicy.ts"
import { DecisionSpendError } from "./DecisionSpendError.ts"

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
  const { maxRequestTokens } = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const inputTokens = yield* pipe(
    options.value,
    S.encodeEffect(S.fromJsonString(S.toCodecJson(options.input))),
    Effect.map(counter.count)
  )
  return yield* Effect.forEach(
    Record.keys(options.decisions),
    <K extends string>(name: K) => {
      const entry: Entry<D> = [name, options.decisions[name]]
      return pipe(
        Record.fromEntries([entry]),
        S.encodeEffect(S.fromJsonString(S.Unknown)),
        Effect.map((json) => ({ entry, weight: counter.count(json) }))
      )
    },
    { concurrency: "unbounded" }
  ).pipe(Effect.map((questions) => ({ questions, remaining: maxRequestTokens - inputTokens })))
})

/** Ask one funded request and record what it spent. A failure only the user can fix becomes an `ProviderError`. */
const send = Effect.fn("Batches.send")(
  function* <Input extends S.Constraint, D extends Decisions>(options: Options<Input, D>) {
    const model = yield* DecisionModel.DecisionModel
    yield* AllowanceStore.assertAvailable
    const response = yield* model.decideSettled(Decision.make({ input: options.input, decisions: options.decisions }), {
      input: options.value
    })
    const spend = yield* Spend.fromResponse(response).pipe(
      Effect.mapError((issue) =>
        DecisionSpendError.make({ description: pipe(issue, SchemaIssue.makeFormatterDefault()) })
      )
    )
    yield* AllowanceStore.record(spend)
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
      const { models } = yield* CurrentTraitsConfig
      return yield* ProviderError.fromAiError(error, { role: "decision", model: models.decision }) ?? error
    })
  })
)

/** Fail when a question exceeds the request limit on its own. `stream` sends such a question in a request of its own. */
export const assertFits = Effect.fn("Batches.assertFits")(function* <Input extends S.Constraint, D extends Decisions>(
  options: Options<Input, D>
) {
  const { questions, remaining } = yield* weigh(options)
  const oversized = Array.flatMap(questions, (question) => (question.weight > remaining ? [question.entry[0]] : []))
  if (Array.isArrayNonEmpty(oversized)) {
    return yield* BatchOversizedError.make({ questions: oversized })
  }
})

/** Emit each funded request as it completes, or its failure with its questions. An invalid request is narrowed to single questions. */
export const stream = Effect.fn("Batches.stream")(function* <Input extends S.Constraint, D extends Decisions>(
  options: Options<Input, D>
) {
  const { maxQuestions } = yield* DecisionPolicy

  // Avoid tokenizing unfunded work. An empty batch requires no allowance.
  if (!Record.isEmptyRecord(options.decisions)) {
    yield* AllowanceStore.assertAvailable
  }
  const { questions, remaining } = yield* weigh(options)
  const groups = Array.map(
    chunksByWeight(questions, {
      maxItems: maxQuestions,
      maxWeight: Math.max(1, remaining),
      weight: (item) => item.weight
    }),
    Array.map((item) => item.entry)
  )

  type Asked<E = never> = Stream.Stream<
    Batch<D>,
    AllowanceError | DatabaseError | ProviderError | E,
    Input["EncodingServices"]
  >

  const request = (entries: ReadonlyArray<Entry<D>>) =>
    send({ ...options, decisions: Record.fromEntries(entries) }).pipe(Effect.map(Result.succeed))

  const ask =
    (narrow: (entries: ReadonlyArray<Entry<D>>) => Asked<AiError.AiError | DecisionSpendError>) =>
    (entries: ReadonlyArray<Entry<D>>): Asked => {
      if (!Array.isReadonlyArrayNonEmpty(entries)) {
        return Stream.empty
      }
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
export const collect = Effect.fn("Batches.collect")(
  <D extends Decisions, E, R>(batches: Stream.Stream<Batch<D>, E, R>) =>
    batches.pipe(
      Stream.mapEffect(
        flow(
          Result.mapError((failure) => failure.error),
          Effect.fromResult
        )
      ),
      Stream.runCollect,
      Effect.map(
        (answered) =>
          Record.fromEntries(Array.flatMap(answered, Record.toEntries)) as {
            readonly [K in keyof D]: Decision.Outcome<D[K]>
          }
      )
    )
)
