import { Array, Effect, Record, type Schema as S } from "effect"
import { Decision, DecisionModel } from "effect/ai"

import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as JsonString from "../util/JsonString.ts"
import { DecisionPolicy } from "./DecisionPolicy.ts"
import * as DecisionSpend from "./DecisionSpend.ts"

/**
 * Answers any number of decisions about one input, in as few requests as the policy allows.
 * Each decision is sent once. A request the provider rejects as invalid is halved and retried.
 */
export const decideBatched = Effect.fn("Decisions.decideBatched")(function* <
  Input extends S.Constraint,
  Decisions extends Readonly<Record<string, Exclude<Decision.Any, Decision.Locate>>>
>(options: { readonly input: Input; readonly value: Input["Type"]; readonly decisions: Decisions }) {
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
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
    Effect.Error<ReturnType<typeof model.decideSettled>>,
    Input["EncodingServices"]
  > =>
    Array.isReadonlyArrayNonEmpty(entries)
      ? model
          .decideSettled(Decision.make({ input: options.input, decisions: Record.fromEntries(entries) }), {
            input: options.value
          })
          .pipe(
            Effect.map((response): ReadonlyArray<Answered> => [
              {
                outcomes: response.outcomes,
                spend: {
                  requests: 1,
                  inputTokens: response.usage.inputTokens ?? 0,
                  outputTokens: response.usage.outputTokens ?? 0,
                  cost: response.metadata.openrouter?.cost ?? 0
                }
              }
            ]),
            Effect.catchIf(
              (error) => error.reason._tag === "InvalidRequestError" && entries.length > 1,
              () => {
                const halves = Array.splitAt(entries, Math.ceil(entries.length / 2))
                return Effect.forEach(halves, ask, { concurrency: "unbounded" }).pipe(Effect.map(Array.flatten))
              }
            )
          )
      : Effect.succeed([])

  const inputTokens = yield* JsonString.stringifyUnknownEffect(options.value).pipe(Effect.map(counter.count))
  const weighed = yield* Effect.forEach(
    Record.toEntries(options.decisions),
    (entry) =>
      JsonString.stringifyUnknownEffect(Record.fromEntries([entry])).pipe(
        Effect.map((json) => ({ entry, weight: counter.count(json) }))
      ),
    { concurrency: "unbounded" }
  )
  const groups = Array.map(
    chunksByWeight(weighed, {
      maxItems: policy.maxQuestions,
      maxWeight: Math.max(1, policy.maxRequestTokens - inputTokens),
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
    [TelemetryConstants.DecisionsCost]: spend.cost
  })
  return { outcomes, spend }
})
