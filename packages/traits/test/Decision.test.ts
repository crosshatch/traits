import { assert, describe, it } from "@effect/vitest"
import { Array, Deferred, Effect, Layer, pipe, Record, Result, Schema as S, Stream, String } from "effect"
import { AiError, Decision, DecisionModel } from "effect/ai"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import { AllowanceLimit } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import { collectBatches, decideBatched, streamBatches } from "../Decision/decideBatched.ts"
import { DecisionPolicy } from "../Decision/DecisionPolicy.ts"
import { type Check, CheckProgress, trackPack } from "../Evaluation/CheckProgress.ts"
import { decideCompliance } from "../Evaluation/Compliance/decideCompliance.ts"
import { Reason } from "../schema/Reason.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as TempAllowance from "./TempAllowance.ts"

const config = Layer.effect(
  TraitsConfig.CurrentTraitsConfig,
  pipe({ models: { decision: "openai/example" } }, S.decodeEffect(TraitsConfig.TraitsConfig), Effect.orDie)
)

const policy: typeof DecisionPolicy.Service = {
  maxRequestTokens: 1_000_000,
  maxQuestions: 64,
  maxPackSegments: 4,
  maxPackTokens: 1_000_000
}

const characterCounter: typeof TokenCounter.Service = {
  fits: (value, limit) => value.length <= limit,
  count: (value) => value.length
}

interface Request {
  readonly evidence: unknown
  readonly texts: ReadonlyArray<string>
  readonly questions: ReadonlyArray<string>
}

/** Flags a question when its target names the trait, and rejects requests over the question limit. */
const layerModel = (requests: Array<Request>, maxQuestions = Infinity) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    DecisionModel.make({
      decide: Effect.fnUntraced(function* (request) {
        const questions = Record.keys(request.decisions)
        if (questions.length > maxQuestions) {
          return yield* AiError.make({
            module: "Test",
            method: "decide",
            reason: AiError.InvalidRequestError.make({})
          })
        }
        const decoded = yield* pipe(
          request.state,
          S.decodeUnknownEffect(S.Struct({ sources: S.Array(S.Struct({ text: S.String })) })),
          Effect.orDie
        )
        const texts = Array.map(decoded.sources, (source) => source.text)
        requests.push({ texts, questions, evidence: request.decisions["1:beta"]?.instructions })
        return {
          answers: Record.fromEntries(
            Array.map(questions, (name) => {
              const [id, traitName] = String.split(name, ":")
              const matches =
                traitName === undefined
                  ? Array.some(texts, String.includes(name))
                  : String.includes(texts[Number(id)]!, traitName)
              const violation = matches ? 0.9 : 0
              return [
                name,
                {
                  _tag: "Classify" as const,
                  label: violation > 0 ? "violation" : "compliant",
                  probabilities: { compliant: 1 - violation, violation, "not-applicable": 0 }
                }
              ]
            })
          ),
          usage: { inputTokens: 10, outputTokens: 3 }
        }
      })
    })
  )

const criteria = { compliant: null, violation: null, "not-applicable": null }

const trait = (name: string) =>
  Trait.Trait.make({ name: Trait.TraitName.make(name), assertion: "Holds.", purpose: Reason.make("Testing.") })

describe("decision spend", () => {
  it("distinguishes a free request from an unpriced request", () => {
    const usage = DecisionModel.DecisionUsage.make({ inputTokens: 12, outputTokens: 3 })
    const free = DecisionSpend.fromResponse({ outcomes: {}, usage, metadata: { openrouter: { cost: 0 } } })
    const missing = DecisionSpend.fromResponse({ outcomes: {}, usage, metadata: {} })
    assert.deepEqual(free, { requests: 1, inputTokens: 12, outputTokens: 3, cost: 0, unpricedRequests: 0 })
    assert.deepEqual(missing, { ...free, unpricedRequests: 1 })
  })
})

describe("decision batching", () => {
  it("chunks consecutively within the item and weight limits", () => {
    const groups = chunksByWeight([3, 3, 3, 9, 1, 1, 1], { maxItems: 2, maxWeight: 6, weight: (n) => n })
    assert.deepEqual(groups, [[3, 3], [3], [9], [1, 1], [1]])
  })

  it.effect("skips empty batches and blocks unfunded requests until the allowance is topped up", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const batch = {
        input: S.Struct({ sources: S.Array(S.Struct({ text: S.String })) }),
        value: { sources: [{ text: "a" }] },
        decisions: { a: Decision.classify({ instructions: "a", criteria }) }
      }
      const model = layerModel(requests)
      const empty = yield* decideBatched({ ...batch, decisions: {} }).pipe(Effect.provide(model))
      assert.deepEqual(empty, { outcomes: {}, spend: DecisionSpend.empty })
      const run = decideBatched(batch).pipe(Effect.provide(model))
      const failure = yield* Effect.flip(run)
      assert.deepInclude(failure, { _tag: "AllowanceError", reason: { _tag: "Exhausted" } })
      assert.isEmpty(requests)
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, AllowanceLimit.make(1))
      yield* run
      assert.lengthOf(requests, 1)
    }).pipe(Effect.provide([TempAllowance.layer(), config]))
  )

  it.effect("propagates a missing model without splitting the batch", () =>
    Effect.gen(function* () {
      const cause = AiError.make({
        module: "Test",
        method: "decide",
        reason: AiError.InvalidRequestError.make({ http: { response: { status: 404, headers: {} } } })
      })
      let calls = 0
      const model = yield* DecisionModel.make({
        decide: () => {
          calls++
          return cause
        }
      })
      const question = Decision.classify({ instructions: "a", criteria })
      const failure = yield* decideBatched({
        input: S.Struct({}),
        value: {},
        decisions: { a: question, b: question }
      }).pipe(Effect.provideService(DecisionModel.DecisionModel, model), Effect.flip)
      assert.deepInclude(failure, {
        _tag: "DecisionModelError",
        problem: "Model",
        model: { provider: "openai", model: "example" }
      })
      assert.propertyVal(failure, "cause", cause)
      assert.strictEqual(calls, 1)
      const spend = yield* AllowanceStore.AllowanceStore.use((allowance) => allowance.sessionSpend)
      assert.deepEqual(spend, DecisionSpend.empty)
    }).pipe(Effect.provide([TempAllowance.layer(1_000_000), config]))
  )

  it.effect("checks the latest spend before retrying a rejected batch", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      let calls = 0
      const model = yield* DecisionModel.make({
        decide: Effect.fnUntraced(function* () {
          calls++
          // A concurrent request consumes the remaining allowance while this request is in flight.
          yield* allowance.record({ ...DecisionSpend.empty, requests: 1, inputTokens: 1_000_000 }).pipe(Effect.orDie)
          return yield* AiError.make({ module: "Test", method: "decide", reason: AiError.InvalidRequestError.make({}) })
        })
      })
      const question = Decision.classify({ instructions: "a", criteria })
      const failure = yield* decideBatched({
        input: S.Struct({}),
        value: {},
        decisions: { a: question, b: question }
      }).pipe(Effect.provideService(DecisionModel.DecisionModel, model), Effect.flip)
      assert.deepInclude(failure, { _tag: "AllowanceError", reason: { _tag: "Exhausted" } })
      assert.strictEqual(calls, 1)
    }).pipe(Effect.provide([TempAllowance.layer(1_000_000), config]))
  )

  it.effect("asks each decision once, splitting by the question limit and halving rejected requests", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const answered: Array<ReadonlyArray<string>> = []
      const names = ["a", "b", "c", "d", "e", "f", "g"]
      const { outcomes, spend } = yield* streamBatches({
        input: S.Struct({ sources: S.Array(S.Struct({ text: S.String })) }),
        value: { sources: [{ text: "c" }] },
        decisions: Record.fromEntries(
          Array.map(names, (name) => [name, Decision.classify({ instructions: name, criteria })])
        )
      }).pipe(
        Stream.tap(({ outcomes }) => Effect.sync(() => answered.push(Record.keys(outcomes)))),
        collectBatches,
        Effect.provide(layerModel(requests, 2)),
        Effect.provideService(DecisionPolicy, { ...policy, maxQuestions: 4 })
      )
      assert.deepEqual(
        Array.sort(
          Array.flatMap(requests, (request) => request.questions),
          String.Order
        ),
        names
      )
      assert.deepEqual(
        Array.map(requests, (request) => request.questions.length),
        [2, 2, 2, 1]
      )
      assert.sameDeepMembers(
        answered,
        Array.map(requests, (request) => request.questions)
      )
      assert.strictEqual(spend.requests, 4)
      assert.strictEqual(spend.inputTokens, 40)
      assert.strictEqual(spend.outputTokens, 12)
      const allowance = yield* AllowanceStore.AllowanceStore
      const total = yield* allowance.sessionSpend
      assert.deepEqual(total, spend)
      assert.deepEqual(
        Array.filter(names, (name) => {
          const outcome = outcomes[name]
          return outcome !== undefined && Result.isSuccess(outcome) && outcome.success.label === "violation"
        }),
        ["c"]
      )
    }).pipe(
      Effect.provideService(TokenCounter, characterCounter),
      Effect.provide([TempAllowance.layer(1_000_000), config])
    )
  )

  it.effect("streams a faster batch before an earlier request completes", () =>
    Effect.gen(function* () {
      const release = yield* Deferred.make<void>()
      const model = yield* DecisionModel.make({
        decide: Effect.fnUntraced(function* ({ decisions }) {
          if (decisions.slow !== undefined) yield* Deferred.await(release)
          return {
            answers: Record.map(decisions, () => ({
              _tag: "Classify" as const,
              label: "compliant",
              probabilities: { compliant: 1, violation: 0, "not-applicable": 0 }
            })),
            usage: { inputTokens: 1, outputTokens: 1 }
          }
        })
      })
      const question = Decision.classify({ instructions: "test", criteria })
      const batches = yield* streamBatches({
        input: S.Struct({}),
        value: {},
        decisions: { slow: question, fast: question }
      }).pipe(
        Stream.map(({ outcomes }) => Record.keys(outcomes)),
        Stream.tap(() => Deferred.succeed(release, undefined)),
        Stream.runCollect,
        Effect.provideService(DecisionModel.DecisionModel, model),
        Effect.provideService(DecisionPolicy, { ...policy, maxQuestions: 1 })
      )
      assert.deepEqual(batches, [["fast"], ["slow"]])
    }).pipe(Effect.provide([TempAllowance.layer(1_000_000), config]))
  )

  it.effect("retires answered checks immediately and clears only outstanding checks on failure", () =>
    Effect.gen(function* () {
      const active = new Set<Check>()
      const finished: Array<Array<string>> = []
      const violations: Array<string> = []
      const result = yield* Stream.make({
        outcomes: {
          "0:beta": Result.succeed({
            label: "violation" as const,
            probabilities: { compliant: 0, violation: 1, "not-applicable": 0 }
          }),
          "0:gamma": Result.succeed({
            label: "violation" as const,
            probabilities: { compliant: 0.49, violation: 0.51, "not-applicable": 0 }
          })
        }
      }).pipe(
        Stream.concat(Stream.fail("failed")),
        trackPack({
          segments: [{ input: { path: "a.ts", content: "alpha" } }],
          traits: [{ trait: trait("alpha") }, { trait: trait("beta") }, { trait: trait("gamma") }]
        }),
        Stream.tap(() => Effect.sync(() => assert.strictEqual(active.size, 1))),
        Stream.runDrain,
        Effect.provideService(CheckProgress, {
          planned: () => {},
          skip: () => {},
          start: (checks) => {
            for (const check of checks) active.add(check)
          },
          finish: (checks, failed) => {
            violations.push(...Array.map(failed, (check) => check.trait))
            for (const check of checks) assert.isTrue(active.delete(check))
            finished.push(Array.map(checks, (check) => check.trait))
          }
        }),
        Effect.provide(config),
        Effect.result
      )
      assert.isTrue(Result.isFailure(result))
      assert.deepEqual(violations, ["beta"])
      assert.deepEqual(finished, [["beta", "gamma"], ["alpha"]])
      assert.strictEqual(active.size, 0)
    })
  )

  it.effect("asks one question per segment and trait, sharing excerpts without sharing answers", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const segments = Array.map(["one", "two has beta", "three", "four"] as const, (content, index) => ({
        input: { path: `${index}.ts`, content }
      }))
      const { outcomes, spend } = yield* decideCompliance({
        segments,
        traits: [
          { trait: trait("alpha") },
          { trait: trait("beta"), enrichment: "Evidence." },
          { trait: trait("gamma") }
        ]
      }).pipe(Effect.provide(layerModel(requests)), Effect.provideService(DecisionPolicy, policy))

      assert.strictEqual(spend.requests, 1)
      assert.lengthOf(requests, 1)
      assert.deepEqual(requests[0]!.texts, ["one", "two has beta", "three", "four"])
      assert.deepEqual(
        requests[0]!.questions,
        Array.flatMap([0, 1, 2, 3], (id) => [`${id}:alpha`, `${id}:beta`, `${id}:gamma`])
      )
      assert.deepInclude(requests[0]!.evidence, { enrichment: "Evidence." })
      assert.deepEqual(
        Array.map(outcomes, (answered) =>
          Record.keys(
            Record.filter(
              answered,
              (outcome) => outcome !== undefined && Result.isSuccess(outcome) && outcome.success.label === "violation"
            )
          )
        ),
        [[], ["beta"], [], []]
      )
      assert.deepEqual(Array.map(outcomes, Record.size), [3, 3, 3, 3])
    }).pipe(
      Effect.provideService(TokenCounter, characterCounter),
      Effect.provide([TempAllowance.layer(1_000_000), config])
    )
  )
})
