import { assert, layer } from "@effect/vitest"
import { Array, Effect, Layer, Record, Schema as S, Stream } from "effect"
import { DecisionModel } from "effect/ai"
import { Digest } from "effect/crypto"

import { Agent } from "../Agent/index.ts"
import { AssessmentStore } from "../AssessmentStore.ts"
import { checkWithRetrieval, type EvidencePolicy } from "../Check/index.ts"
import { InputResolver } from "../Input/index.ts"
import { Money } from "../schema/index.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestTrait from "./TestTrait.ts"

const limits = { maxRequests: 2, maxMatches: 5, maxTokens: 500 }
const path = "src/value.ts"
const entry = { strategy: "exports", scope: { path: "src/index.ts" }, parameters: {} }
const run = Effect.fnUntraced(function* (
  script: ReadonlyArray<Readonly<Record<string, string>>>,
  policy: EvidencePolicy = { limits }
) {
  const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision: "openai/example" } })
  const traits = yield* Effect.forEach(
    Record.keys(script[0] ?? {}),
    Effect.fnUntraced(function* (_, index) {
      const trait = yield* S.decodeEffect(Trait.Trait)({
        name: `example-${index}`,
        purpose: "Test",
        assertion: "Use a namespace export.",
        path
      })
      return yield* TestTrait.resolve(trait)
    }),
    { concurrency: 1 }
  )
  const calls: Array<DecisionModel.ProviderOptions> = []
  const model = yield* DecisionModel.make({
    decide: (request) => {
      const labels = script[calls.length]
      assert.isDefined(labels)
      assert.deepEqual(Record.keys(request.decisions), Record.keys(labels))
      calls.push(request)
      return Effect.succeed({
        answers: Record.map(request.decisions, (decision, key) => {
          if (decision._tag !== "Classify") throw new Error("Expected classification")
          const label = labels[key]
          assert.isDefined(label)
          assert.property(decision.criteria, label)
          return {
            _tag: "Classify" as const,
            label,
            probabilities: Record.map(decision.criteria, (_, name) => (name === label ? 1 : 0))
          }
        }),
        metadata: { openrouter: { cost: 1 } },
        usage: { inputTokens: 10, outputTokens: 1 }
      })
    }
  })
  const reads: Array<string> = []
  const report = yield* checkWithRetrieval(policy).pipe(
    Effect.provideService(DecisionModel.DecisionModel, model),
    Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
    Effect.provideService(Trait.TraitResolver, { traits: Effect.succeed(traits) }),
    Effect.provideService(Agent, TestAgent.unexpected),
    Effect.provideService(InputResolver, {
      paths: Effect.succeed([path, "src/index.ts"]),
      read: (file) => {
        reads.push(file)
        return Effect.succeed({
          path: file,
          content: file === path ? "export const value = 1" : 'export { value as renamed } from "./value"'
        })
      }
    }),
    Effect.provideService(Segmenter, { segment: (input) => Stream.make({ input }) }),
    Effect.provideService(AssessmentStore, {
      lookup: () => Effect.die("Unexpected cache lookup"),
      record: () => Effect.die("Unexpected cache write"),
      dismiss: () => Effect.die("Unexpected dismissal")
    })
  )
  assert.lengthOf(calls, script.length)
  return { calls, reads, results: Array.map(traits, (trait) => report.files[path]?.traits[trait.pin.path]) }
})

layer(Layer.mergeAll(TempAllowance.layer(Money.Unlimited), Digest.layerWebCrypto))("evidence routing", (it) => {
  it.effect("batches demand, plans only workspace gaps and reassesses just the affected trait", () =>
    Effect.gen(function* () {
      const { calls, reads, results } = yield* run([
        { s0_t0: "compliant", s0_t1: "compliant", s0_t2: "not-applicable", s0_t3: "compliant" },
        { s0_t0: "local", s0_t1: "workspace", s0_t3: "ambiguous" },
        { s0_t1: "entry" },
        { s0_t1: "violation" }
      ])
      assert.sameMembers(reads, [path, "src/index.ts"])
      const instructions = calls[3]?.decisions.s0_t1?.instructions
      const { enrichment } = yield* S.decodeUnknownEffect(S.Struct({ enrichment: S.String }))(instructions)
      assert.include(enrichment, "value as renamed")
      assert.include(enrichment, "src/index.ts")
      assert.deepInclude(results[3], { reason: { _tag: "AmbiguousTrait" } })
      assert.deepEqual(
        Array.map(results, (result) =>
          result?._tag === "Assessed" ? result.assessment.segments[0].scores.probabilities.violation : undefined
        ),
        [0, 1, 0, undefined]
      )
    })
  )

  it.effect("leaves unrelated files unread for local judgments", () =>
    Effect.gen(function* () {
      const { reads } = yield* run([{ s0_t0: "compliant" }, { s0_t0: "local" }])
      assert.deepEqual(reads, [path])
    })
  )

  it.effect("requires host evidence even for confident non-applicability", () =>
    Effect.gen(function* () {
      const { results } = yield* run([{ s0_t0: "not-applicable" }, { s0_t0: "violation" }], {
        limits,
        required: () => [entry]
      })
      assert.strictEqual(results[0]?._tag, "Assessed")
    })
  )

  it.effect("never falls back to a local pass when evidence cannot be obtained", () =>
    Effect.gen(function* () {
      const { results } = yield* run([{ s0_t0: "compliant" }, { s0_t0: "workspace" }, { s0_t0: "unsupported" }])
      assert.deepInclude(results[0], { reason: { _tag: "EvidenceUnavailable", reason: "Unsupported" } })
      for (const [reason, request] of [
        ["Unresolved", { ...entry, scope: { path: "missing.ts" } }],
        ["Truncated", entry]
      ] as const) {
        const attempt = yield* run([{ s0_t0: "compliant" }], {
          limits: { ...limits, maxTokens: 1 },
          required: () => [request]
        })
        assert.deepInclude(attempt.results[0], { reason: { _tag: "EvidenceUnavailable", reason } })
      }
    })
  )
})
