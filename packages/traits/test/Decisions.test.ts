import { assert, describe, it } from "@effect/vitest"
import { Array, Effect, Layer, Record, Result, Schema as S, String } from "effect"
import { AiError, Decision, DecisionModel } from "effect/ai"

import { decideCompliance } from "../Decisions/Compliance/decideCompliance.ts"
import { decideBatched } from "../Decisions/decideBatched.ts"
import { DecisionPolicy } from "../Decisions/DecisionPolicy.ts"
import { Threshold } from "../schema/Threshold.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"

const policy: typeof DecisionPolicy.Service = {
  maxRequestTokens: 1_000_000,
  maxQuestions: 64,
  maxPackSegments: 4,
  maxPackTokens: 1_000_000,
  recheckThreshold: Threshold.make(0.2)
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

/** Reports a violation of a decision exactly when some excerpt names it, and rejects requests over the question limit. */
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
        const decoded = yield* S.decodeUnknownEffect(S.Struct({ sources: S.Array(S.Struct({ text: S.String })) }))(
          request.state
        ).pipe(Effect.orDie)
        const texts = Array.map(decoded.sources, (source) => source.text)
        requests.push({ texts, questions, evidence: request.decisions.beta?.instructions })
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
          usage: { inputTokens: 10, outputTokens: 0 }
        }
      })
    })
  )

const criteria = { compliant: null, violation: null, "not-applicable": null }

const trait = (name: string) =>
  Trait.Trait.make({ name: Trait.TraitName.make(name), assertion: "Holds.", purpose: "Testing." })

describe("decision batching", () => {
  it("chunks consecutively within the item and weight limits", () => {
    const groups = chunksByWeight([3, 3, 3, 9, 1, 1, 1], { maxItems: 2, maxWeight: 6, weight: (n) => n })
    assert.deepEqual(groups, [[3, 3], [3], [9], [1, 1], [1]])
  })

  it.effect("asks each decision once, splitting by the question limit and halving rejected requests", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const names = ["a", "b", "c", "d", "e", "f", "g"]
      const { outcomes, spend } = yield* decideBatched({
        input: S.Struct({ sources: S.Array(S.Struct({ text: S.String })) }),
        value: { sources: [{ text: "c" }] },
        decisions: Record.fromEntries(
          Array.map(names, (name) => [name, Decision.classify({ instructions: name, criteria })])
        )
      }).pipe(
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
      assert.strictEqual(spend.requests, 4)
      assert.strictEqual(spend.inputTokens, 40)
      assert.deepEqual(
        Array.filter(names, (name) => {
          const outcome = outcomes[name]
          return outcome !== undefined && Result.isSuccess(outcome) && outcome.success.label === "violation"
        }),
        ["c"]
      )
    }).pipe(Effect.provideService(TokenCounter, characterCounter))
  )

  it.effect("decides segments together, then alone only for the traits flagged", () =>
    Effect.gen(function* () {
      const requests: Array<Request> = []
      const segments = Array.map(["one", "two has beta", "three", "four"] as const, (content, index) => ({
        input: { path: `${index}.ts`, content }
      }))
      const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision: "openai/example" } })
      const { outcomes, spend } = yield* decideCompliance({
        segments,
        traits: [
          { trait: trait("alpha") },
          { trait: trait("beta"), enrichment: "Evidence." },
          { trait: trait("gamma") }
        ]
      }).pipe(
        Effect.provide(layerModel(requests)),
        Effect.provideService(DecisionPolicy, policy),
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config)
      )

      assert.deepEqual(
        Array.map(requests, (request) => [request.texts.length, request.questions]),
        [
          [4, ["alpha", "beta", "gamma"]],
          [1, ["beta"]],
          [1, ["beta"]],
          [1, ["beta"]],
          [1, ["beta"]]
        ]
      )
      for (const request of requests) {
        assert.deepInclude(request.evidence, { enrichment: "Evidence." })
      }
      assert.strictEqual(spend.requests, 5)
      assert.deepEqual(
        Array.map(outcomes, (answered) =>
          Record.keys(
            Record.filter(answered, (outcome) => Result.isSuccess(outcome) && outcome.success.label === "violation")
          )
        ),
        [[], ["beta"], [], []]
      )
      assert.deepEqual(Array.map(outcomes, Record.size), [3, 3, 3, 3])
    }).pipe(Effect.provideService(TokenCounter, characterCounter))
  )
})
