import type * as AiError from "effect/ai/AiError"
import * as Decision from "effect/ai/Decision"
import * as DecisionModel from "effect/ai/DecisionModel"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { flow, pipe } from "effect/Function"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as S from "effect/Schema"
import * as SchemaIssue from "effect/SchemaIssue"
import * as Stream from "effect/Stream"
import * as SynchronizedRef from "effect/SynchronizedRef"

import { ProviderError, retryRateLimited } from "../Provider/index.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import { BatchOversizedError } from "./BatchOversizedError.ts"
import { DecisionPolicy } from "./DecisionPolicy.ts"
import { DecisionSpendError } from "./DecisionSpendError.ts"
import * as Spend from "./Spend.ts"
import { SpendTally } from "./SpendTally.ts"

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
    Effect.flatMap(counter.count)
  )
  return yield* Effect.forEach(
    Record.keys(options.decisions),
    <K extends string>(name: K) => {
      const entry: Entry<D> = [name, options.decisions[name]]
      return pipe(
        Record.fromEntries([entry]),
        S.encodeEffect(S.fromJsonString(S.Unknown)),
        Effect.flatMap(counter.count),
        Effect.map((weight) => ({ entry, weight }))
      )
    },
    { concurrency: "unbounded" }
  ).pipe(Effect.map((questions) => ({ questions, remaining: maxRequestTokens - inputTokens })))
})

/** Ask one request and tally what it spent. A failure only the user can fix becomes an `ProviderError`. */
const send = Effect.fn("Batches.send")(
  function* <Input extends S.Constraint, D extends Decisions>(options: Options<Input, D>) {
    const model = yield* DecisionModel.DecisionModel
    const response = yield* model.decideSettled(Decision.make({ input: options.input, decisions: options.decisions }), {
      input: options.value
    })
    const tally = yield* SpendTally
    const { requests, tokens, unpricedRequests, cost } = yield* Spend.fromResponse(response).pipe(
      Effect.tap((spend) => SynchronizedRef.updateEffect(tally, (total) => Spend.add(total, spend))),
      Effect.mapError((issue) =>
        DecisionSpendError.make({ description: pipe(issue, SchemaIssue.makeFormatterDefault()) })
      )
    )
    yield* Effect.annotateCurrentSpan({
      [TelemetryConstants.DecisionsCount]: Record.size(options.decisions),
      [TelemetryConstants.DecisionsRequests]: requests,
      [TelemetryConstants.DecisionsInputTokens]: tokens.input,
      [TelemetryConstants.DecisionsOutputTokens]: tokens.output,
      [TelemetryConstants.DecisionsUnpricedRequests]: unpricedRequests,
      [TelemetryConstants.DecisionsCost]: cost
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

/** Emit each request as it completes, or its failure with its questions. An invalid request is narrowed to single questions. */
export const stream = Effect.fn("Batches.stream")(function* <Input extends S.Constraint, D extends Decisions>(
  options: Options<Input, D>
) {
  const { maxQuestions } = yield* DecisionPolicy
  const { questions, remaining } = yield* weigh(options)
  const groups = Array.map(
    chunksByWeight(questions, {
      maxItems: maxQuestions,
      maxWeight: Math.max(1, remaining),
      weight: (item) => item.weight
    }),
    Array.map((item) => item.entry)
  )

  type Asked<E = never> = Stream.Stream<Batch<D>, ProviderError | E, Input["EncodingServices"]>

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

  return Stream.fromIterable(groups).pipe(
    Stream.flatMap(
      ask((entries) =>
        Stream.fromEffect(request(Array.take(entries, 1))).pipe(Stream.concat(halve(Array.drop(entries, 1))))
      ),
      { concurrency: "unbounded" }
    )
  )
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
