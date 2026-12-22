import { assert, describe, it } from "@effect/vitest"
import { Array, Deferred, Effect, Layer, Order, pipe, Record, Result, Schema as S, Stream, String } from "effect"
import { AiError, Decision, DecisionModel } from "effect/ai"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as Batches from "../Decision/Batches.ts"
import { DecisionPolicy } from "../Decision/DecisionPolicy.ts"
import { type Check, CheckProgress, trackPack } from "../Evaluation/CheckProgress.ts"
import { decideCompliance } from "../Evaluation/Compliance/decideCompliance.ts"
import { Digest, Reason, TokenCount, Money } from "../schema/index.ts"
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

/** Flag questions named in the input and reject the requests chosen by `rejects`. */
const layerModel = (requests: Array<Request>, rejects: (questions: ReadonlyArray<string>) => boolean = () => false) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    DecisionModel.make({
      decide: Effect.fnUntraced(function* (request) {
        const questions = Record.keys(request.decisions)
        if (rejects(questions)) {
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
        requests.push({ texts, questions, evidence: request.decisions.s1_t1?.instructions })
        return {
          answers: Record.fromEntries(
            Array.map(questions, (name) => {
              const violation = Array.some(texts, String.includes(name)) ? 0.9 : 0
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
          metadata: { openrouter: { cost: 1 } },
          usage: { inputTokens: 10, outputTokens: 3 }
        }
      })
    })
  )

const criteria = { compliant: null, violation: null, "not-applicable": null }

const trait = (path: string) => ({
  resolved: {
    file: { path, digest: Digest.Digest.make(String.repeat("a", 64)) },
    content: Trait.Trait.make({
      name: Trait.TraitName.make("same"),
      assertion: "Holds.",
      purpose: Reason.make("Testing.")
    })
  }
})

describe("decision spend", () => {
  it("defaults omitted spend fields to zero", () => {
    assert.deepEqual(DecisionSpend.DecisionSpend.make({ requests: 1 }), {
      requests: 1,
      tokens: { input: 0, output: 0 },
      cost: 0,
      unpricedRequests: 0
    })
  })

  it.effect("reports unsafe totals as typed failures", () =>
    Effect.gen(function* () {
      const max = TokenCount.make(Number.MAX_SAFE_INTEGER)
      const one = TokenCount.make(1)
      for (const [a, b] of [
        [{ tokens: { input: max } }, { tokens: { input: one } }],
        [{ tokens: { output: max } }, { tokens: { output: one } }],
        [{ requests: Number.MAX_SAFE_INTEGER }, { requests: 1 }],
        [{ unpricedRequests: Number.MAX_SAFE_INTEGER }, { unpricedRequests: 1 }],
        [{ cost: Money.Usd.make(5_000_000) }, { cost: Money.Usd.make(5_000_000) }],
        // The nanodollar sum is safe but cannot round-trip through a USD number.
        [{ cost: Money.Usd.make(9_007_199) }, { cost: Money.Usd.make(0.25474099) }]
      ] as const) {
        const first = DecisionSpend.DecisionSpend.make(a)
        const second = DecisionSpend.DecisionSpend.make(b)
        const total = yield* Effect.result(DecisionSpend.add(first, second))
        assert.isTrue(Result.isFailure(total))
      }
    })
  )

  it.effect("distinguishes a free request from an unpriced request", () =>
    Effect.gen(function* () {
      const usage = DecisionModel.DecisionUsage.make({ inputTokens: 12, outputTokens: 3 })
      const free = yield* DecisionSpend.fromResponse({ outcomes: {}, usage, metadata: { openrouter: { cost: 0 } } })
      const paid = yield* DecisionSpend.fromResponse({
        outcomes: {},
        usage,
        metadata: { openrouter: { cost: 0.003123456 } }
      })
      assert.strictEqual(paid.cost, 0.003123456)
      assert.strictEqual(paid.unpricedRequests, 0)
      const missing = yield* DecisionSpend.fromResponse({ outcomes: {}, usage, metadata: {} })
      assert.deepEqual(free, {
        requests: 1,
        tokens: { input: TokenCount.make(12), output: TokenCount.make(3) },
        cost: Money.Usd.make(0),
        unpricedRequests: 0
      })
      assert.deepEqual(missing, { ...free, unpricedRequests: 1 })
      const unpriced = yield* DecisionSpend.fromResponse({
        outcomes: {},
        usage: DecisionModel.DecisionUsage.make({ inputTokens: -1 }),
        metadata: {}
      })
      assert.deepEqual(unpriced, DecisionSpend.DecisionSpend.make({ requests: 1, unpricedRequests: 1 }))
    })
  )

  it.effect("defaults invalid counts to zero while retaining valid counts and charges", () =>
    Effect.gen(function* () {
      for (const usage of [
        { inputTokens: -1, outputTokens: 2 },
        { inputTokens: 1, outputTokens: 0.5 }
      ]) {
        const model = yield* DecisionModel.make({
          decide: () =>
            Effect.succeed({
              answers: {},
              metadata: { openrouter: { cost: 0.25 } },
              usage
            })
        })
        yield* Batches.stream({
          input: S.Struct({}),
          value: {},
          decisions: { a: Decision.classify({ instructions: "a", criteria }) }
        }).pipe(Batches.collect, Effect.provideService(DecisionModel.DecisionModel, model))
      }
      const spend = yield* AllowanceStore.AllowanceStore.use((allowance) => allowance.sessionSpend)
      assert.strictEqual(spend.requests, 2)
      assert.strictEqual(spend.cost, 0.5)
      assert.strictEqual(spend.tokens.input, 1)
      assert.strictEqual(spend.tokens.output, 2)
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(1)), config]))
  )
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
      const empty = yield* Batches.stream({ ...batch, decisions: {} }).pipe(Batches.collect, Effect.provide(model))
      assert.deepEqual(empty, {})
      const run = Batches.stream(batch).pipe(Batches.collect, Effect.provide(model))
      const failure = yield* Effect.flip(run)
      assert.deepInclude(failure, { _tag: "AllowanceError", reason: { _tag: "Exhausted" } })
      assert.isEmpty(requests)
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(1))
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
      const failure = yield* Batches.stream({
        input: S.Struct({}),
        value: {},
        decisions: { a: question, b: question }
      }).pipe(Batches.collect, Effect.provideService(DecisionModel.DecisionModel, model), Effect.flip)
      assert.deepInclude(failure, {
        _tag: "DecisionModelError",
        problem: "Model",
        model: { provider: "openai", model: "example" }
      })
      assert.propertyVal(failure, "cause", cause)
      assert.strictEqual(calls, 1)
      const spend = yield* AllowanceStore.AllowanceStore.use((allowance) => allowance.sessionSpend)
      assert.deepEqual(spend, DecisionSpend.DecisionSpend.make({}))
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config]))
  )

  it.effect("checks the latest spend before retrying a rejected batch", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      let calls = 0
      const model = yield* DecisionModel.make({
        decide: Effect.fnUntraced(function* () {
          calls++
          // A concurrent request consumes the remaining allowance while this request is in flight.
          yield* allowance
            .record(
              DecisionSpend.DecisionSpend.make({
                requests: 1,
                tokens: { input: TokenCount.make(1) },
                cost: Money.Usd.make(10)
              })
            )
            .pipe(Effect.orDie)
          return yield* AiError.make({ module: "Test", method: "decide", reason: AiError.InvalidRequestError.make({}) })
        })
      })
      const question = Decision.classify({ instructions: "a", criteria })
      const failure = yield* Batches.stream({
        input: S.Struct({}),
        value: {},
        decisions: { a: question, b: question }
      }).pipe(Batches.collect, Effect.provideService(DecisionModel.DecisionModel, model), Effect.flip)
      assert.deepInclude(failure, { _tag: "AllowanceError", reason: { _tag: "Exhausted" } })
      assert.strictEqual(calls, 1)
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config]))
  )

  it.effect("asks each decision once, narrowing a rejected request to the questions that cause it", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const names = ["a", "b", "c", "d", "e", "f", "g"]
      const batch = {
        input: S.Struct({ sources: S.Array(S.Struct({ text: S.String })) }),
        value: { sources: [{ text: "c" }] },
        decisions: Record.fromEntries(
          Array.map(names, (name) => [name, Decision.classify({ instructions: name, criteria })])
        )
      }
      const batches = yield* Batches.stream(batch).pipe(
        Stream.runCollect,
        Effect.provide(layerModel(requests, (questions) => questions.length > 2 || Array.contains(questions, "g")))
      )
      const answered = Array.getSuccesses(batches)
      const outcomes = Record.fromEntries(Array.flatMap(answered, Record.toEntries))
      assert.deepEqual(
        Array.sort(
          Array.flatMap(requests, (request) => request.questions),
          String.Order
        ),
        ["a", "b", "c", "d", "e", "f"]
      )
      assert.deepEqual(
        Array.sort(
          Array.map(requests, (request) => request.questions.length),
          Order.Number
        ),
        [1, 1, 1, 1, 2]
      )
      assert.sameDeepMembers(
        Array.map(answered, Record.keys),
        Array.map(requests, (request) => request.questions)
      )
      assert.deepEqual(
        Array.flatMap(Array.getFailures(batches), ({ questions }) => questions),
        ["g"]
      )
      const allowance = yield* AllowanceStore.AllowanceStore
      const spend = yield* allowance.sessionSpend
      assert.strictEqual(spend.requests, 5)
      assert.strictEqual(spend.tokens.input, 50)
      assert.strictEqual(spend.tokens.output, 15)
      assert.deepEqual(
        Array.filter(names, (name) => {
          const outcome = outcomes[name]
          return outcome !== undefined && Result.isSuccess(outcome) && outcome.success.label === "violation"
        }),
        ["c"]
      )

      const attempts: Array<number> = []
      const unanswerable = yield* Batches.stream(batch).pipe(
        Stream.runCollect,
        Effect.provide(
          layerModel(requests, (questions) => {
            attempts.push(questions.length)
            return true
          })
        )
      )
      assert.deepEqual(Array.sort(attempts, Order.Number), [1, 1, 3, 4])
      assert.isEmpty(Array.getSuccesses(unanswerable))
      assert.deepEqual(
        Array.sort(
          Array.flatMap(Array.getFailures(unanswerable), ({ questions }) => questions),
          String.Order
        ),
        names
      )
      const unchanged = yield* allowance.sessionSpend
      assert.deepEqual(unchanged, spend)
    }).pipe(
      Effect.provideService(TokenCounter, characterCounter),
      Effect.provideService(DecisionPolicy, { ...policy, maxQuestions: 4 }),
      Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config])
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
            metadata: { openrouter: { cost: 1 } },
            usage: { inputTokens: 1, outputTokens: 1 }
          }
        })
      })
      const question = Decision.classify({ instructions: "test", criteria })
      const batches = yield* Batches.stream({
        input: S.Struct({}),
        value: {},
        decisions: { slow: question, fast: question }
      }).pipe(
        Stream.map((batch) => batch.pipe(Result.getOrThrow, Record.keys)),
        Stream.tap(() => Deferred.succeed(release, undefined)),
        Stream.runCollect,
        Effect.provideService(DecisionModel.DecisionModel, model),
        Effect.provideService(DecisionPolicy, { ...policy, maxQuestions: 1 })
      )
      assert.deepEqual(batches, [["fast"], ["slow"]])
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config]))
  )

  it.effect("retires answered checks immediately and clears only outstanding checks on failure", () =>
    Effect.gen(function* () {
      const active = new Set<Check>()
      const finished: Array<Array<string>> = []
      const violations: Array<string> = []
      const result = yield* Stream.make({
        outcomes: {
          s0_t1: Result.succeed({
            label: "violation" as const,
            probabilities: { compliant: 0, violation: 1, "not-applicable": 0 }
          }),
          s0_t2: Result.succeed({
            label: "violation" as const,
            probabilities: { compliant: 0.49, violation: 0.51, "not-applicable": 0 }
          })
        }
      }).pipe(
        Stream.concat(Stream.fail("failed")),
        trackPack({
          segments: [{ input: { path: "a.ts", content: "alpha" } }],
          traits: [trait("a.md"), trait("b.md"), trait("c.md")]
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
      assert.deepEqual(violations, ["b.md"])
      assert.deepEqual(finished, [["b.md", "c.md"], ["a.md"]])
      assert.strictEqual(active.size, 0)
    })
  )

  it.effect("asks one question per segment and trait, sharing excerpts without sharing answers", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const prefix = String.repeat("long-trait-name-", 5)
      const segments = Array.map(["one", "two has s1_t1", "three", "four"] as const, (content, index) => ({
        input: { path: `${index}.ts`, content }
      }))
      const answered = yield* decideCompliance({
        segments,
        traits: [
          trait(`${prefix}alpha.md`),
          { ...trait(`${prefix}beta.md`), enrichment: "Evidence." },
          trait("gamma.md")
        ]
      }).pipe(
        Stream.runCollect,
        Effect.map(Array.flatten),
        Effect.provide(layerModel(requests)),
        Effect.provideService(DecisionPolicy, policy)
      )
      assert.deepEqual(
        Array.map(answered, ({ segment, trait }) => `${segment}:${trait}`),
        Array.flatMap([0, 1, 2, 3], (id) =>
          Array.map([`${prefix}alpha.md`, `${prefix}beta.md`, "gamma.md"], (path) => `${id}:${path}`)
        )
      )

      assert.lengthOf(requests, 1)
      assert.deepEqual(requests[0]!.texts, ["one", "two has s1_t1", "three", "four"])
      assert.deepEqual(
        requests[0]!.questions,
        Array.flatMap([0, 1, 2, 3], (id) => [`s${id}_t0`, `s${id}_t1`, `s${id}_t2`])
      )
      assert.deepInclude(requests[0]!.evidence, { enrichment: "Evidence." })
      assert.deepEqual(
        Array.flatMap(answered, ({ segment, trait, outcome }) =>
          Result.isSuccess(outcome) && outcome.success.label === "violation" ? [`${segment}:${trait}`] : []
        ),
        [`1:${prefix}beta.md`]
      )
    }).pipe(
      Effect.provideService(TokenCounter, characterCounter),
      Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config])
    )
  )
})
