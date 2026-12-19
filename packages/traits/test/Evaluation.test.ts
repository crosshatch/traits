import { NodeServices } from "@effect/platform-node"
import { assert, describe, it, layer } from "@effect/vitest"
import { Array, Effect, Exit, FileSystem, Layer, pipe, Record, Ref, Result, Schema as S, Stream, String } from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import { Agent, AgentError } from "../Agent/Agent.ts"
import * as Assessment from "../Assessment/index.ts"
import * as Budget from "../Budget/index.ts"
import { type Check, CheckProgress } from "../Evaluation/CheckProgress.ts"
import { segmentResultFromOutcome } from "../Evaluation/Compliance/segmentResultFromOutcome.ts"
import * as Evaluation from "../Evaluation/index.ts"
import * as SegmentResult from "../EvaluationResult/SegmentResult.ts"
import { Input, InputResolver } from "../Input/index.ts"
import * as GlobPatterns from "../schema/GlobPatterns.ts"
import * as RegexPatterns from "../schema/RegexPatterns.ts"
import { defaultThreshold as threshold, Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { Segment } from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as Trait from "../Trait/index.ts"
import * as ResolvedTrait from "../Trait/ResolvedTrait.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as Digest from "../util/Digest.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TempRepo from "./TempRepo.ts"

const digest = String.repeat("a", 64)

const { Assessed, Excluded, Incomplete } = Evaluation.TraitEvaluation.cases
const Reason = Assessment.IncompleteAssessmentReason.cases

/** Validate the way the state and report are decoded, where an unknown key is an error. */
const accepts = (schema: Parameters<typeof S.decodeUnknownExit>[0]) => {
  const decode = S.decodeUnknownExit(schema, { onExcessProperty: "error" })
  return (value: unknown) => Exit.isSuccess(decode(value))
}

describe("evaluation results", () => {
  it("requires canonical workspace-relative paths and trait names as keys", () => {
    const valid = S.is(WorkspacePath)
    const excluded = { _tag: "Excluded", by: "path" }
    assert.isTrue(valid(".config/a.ts"))
    for (const path of ["", ".", "..", "./a", "a/../b", "a//b", "a/", "/a", "C:/a", "a\\b"]) {
      assert.isFalse(valid(path))
      assert.isFalse(
        accepts(Evaluation.Evaluation)({
          model: "openai/example",
          threshold,
          traits: [],
          files: { [path]: { digest, traits: { example: excluded } } }
        })
      )
    }
    assert.isTrue(accepts(Evaluation.FileEvaluation)({ digest, traits: { example: excluded } }))
    assert.isFalse(accepts(Evaluation.FileEvaluation)({ digest, traits: { "traits/example.md": excluded } }))
    assert.isFalse(accepts(Evaluation.FileEvaluation)({ digest, traits: {} }))
  })

  it("gives every trait and file pair exactly one tagged outcome", () => {
    const valid = S.is(Evaluation.TraitEvaluation)
    const assessment = { segments: [{ applicability: 1, adherence: 0.4 }] }
    assert.isTrue(valid({ _tag: "Excluded", by: "content" }))
    assert.isTrue(valid({ _tag: "Assessed", assessment }))
    assert.isTrue(valid({ _tag: "Incomplete", reason: { _tag: "BudgetExhausted" } }))
    assert.isTrue(valid({ _tag: "Incomplete", reason: { _tag: "ModelTimeout" }, partial: assessment }))
    assert.isFalse(valid({}))
    assert.isFalse(valid({ by: "path" }))
    assert.isFalse(valid({ _tag: "Assessed", assessment: { segments: [] } }))
    assert.isFalse(valid({ _tag: "Assessed", ...assessment }))
    assert.isFalse(valid({ _tag: "Incomplete", reason: "Budget exhausted." }))
  })

  it("checks disputes against the evaluation threshold for complete and partial assessments", () => {
    const valid = accepts(Evaluation.Evaluation)
    const assessment = { segments: [{ applicability: 1, adherence: 0.5, disputed: "Evidence" }] }
    for (const example of [
      { _tag: "Assessed", assessment },
      { _tag: "Incomplete", reason: { _tag: "BudgetExhausted" }, partial: assessment }
    ]) {
      const run = { model: "openai/example", traits: [], files: { "file.ts": { digest, traits: { example } } } }
      assert.isTrue(valid({ ...run, threshold: [0.6, 0.7] }))
      assert.isFalse(valid({ ...run, threshold }))
    }
  })

  it("requires applicability and enforces conditional adherence on each segment", () => {
    const valid = accepts(Assessment.SegmentAssessment)
    assert.isFalse(valid({}))
    assert.isFalse(valid({ adherence: 0.7 }))
    assert.isFalse(valid({ applicability: 0.1 }))
    assert.isFalse(valid({ applicability: 0, adherence: 0 }))
    assert.isTrue(valid({ applicability: 0 }))
    assert.isTrue(valid({ applicability: 0.1, adherence: 0 }))
    assert.isTrue(valid({ applicability: 1, adherence: 1 }))
  })

  it.effect("keeps conditional adherence below the subject cutoff and judges only applicable segments", () =>
    Effect.gen(function* () {
      const valid = S.is(Assessment.Assessment)
      assert.isFalse(valid({ segments: [{ applicability: 0.7 }] }))
      assert.isTrue(valid({ segments: [{ applicability: 0.2, adherence: 0.9 }] }))
      assert.isFalse(valid({ segments: [{ applicability: 1, adherence: 1.1 }] }))
      assert.isFalse(valid({ segments: [{ applicability: 1, adherence: 0.1, disputed: " " }] }))
      const location = { start: { line: 2, column: 1 }, end: { line: 4, column: 5 } }
      const assessment = yield* S.decodeEffect(Assessment.Assessment)({
        segments: [
          { applicability: 0.49, adherence: 0.1 },
          { applicability: 0.55, adherence: 0.5 },
          { location: "2:1-4:5", applicability: 1, adherence: 0.44 }
        ]
      })
      const outcome = Evaluation.TraitEvaluation.cases.Assessed.make({ assessment })
      const json = yield* JsonString.encode(Evaluation.TraitEvaluation)(outcome)
      const saved = yield* JsonString.decode(Evaluation.TraitEvaluation)(json)
      assert.deepEqual<unknown>(saved, Assessed.make({ assessment }))
      const violating = Array.filter(assessment.segments, Assessment.violates(threshold))
      assert.deepEqual<unknown>(violating, [{ location, applicability: 1, adherence: 0.44 }])
      assert.deepEqual<unknown>(
        Array.map(assessment.segments, (segment) => Assessment.verdict(threshold, segment)),
        ["applicability", "adherence", "violation"]
      )
    })
  )
})

describe("shared cutoff pair", () => {
  it.effect("validates the interval and applies it to the subject first, then the assertion", () =>
    Effect.gen(function* () {
      const models = { decision: "openai/example" } as const
      const decode = S.decodeEffect(TraitsConfig.TraitsConfig)
      const config = yield* decode({ models })
      assert.deepEqual<unknown>(config.threshold, [0.45, 0.55])
      const custom = yield* decode({ models, threshold: [0.5, 0.5] })
      const valid = accepts(TraitsConfig.TraitsConfig)
      for (const invalid of [[-0.1, 0.5], [0.6, 0.4], [0, 2], [0.2], [0.2, 0.3, 0.4], 0.5]) {
        assert.isFalse(valid({ models, threshold: invalid }))
      }
      const score = S.decodeEffect(Assessment.SegmentAssessment)
      for (const [applicability, adherence, result] of [
        [0.44, 0.5, "not-applicable"],
        [0.45, 0.1, "applicability"],
        [0.5, 0.5, "applicability"],
        [0.55, 0.44, "violation"],
        [0.55, 0.45, "adherence"],
        [0.9, 0.5, "adherence"],
        [1, 0.55, "compliant"]
      ] as const) {
        const segment = yield* score({ applicability, adherence })
        assert.strictEqual(Assessment.verdict(threshold, segment), result)
        assert.strictEqual(Assessment.violates(threshold)(segment), result === "violation")
        assert.strictEqual(Assessment.violates(custom.threshold)(segment), applicability >= 0.5 && adherence < 0.5)
      }
      const unconditional = yield* score({ applicability: 1, adherence: 0.5 })
      assert.strictEqual(Assessment.verdict(threshold, unconditional), "adherence")
      assert.strictEqual(Assessment.verdict(custom.threshold, unconditional), "compliant")
    })
  )

  it.effect("retains disputes only while a segment still violates the trait", () =>
    Effect.gen(function* () {
      const original = yield* pipe(
        { segments: [{ location: "2:1-4:5", applicability: 0.6, adherence: 0.1, disputed: "Evidence" }] },
        S.decodeEffect(Assessment.Assessment)
      )
      const range = S.decodeEffect(Threshold)
      const narrower = yield* range([0.4, 0.5])
      const kept = Assessment.reinterpret(original, narrower)
      assert.strictEqual(kept.segments[0], original.segments[0])
      assert.strictEqual(Assessment.verdict(narrower, kept.segments[0]), "disputed")
      const uncertainAssertion = yield* range([0.1, 0.5])
      assert.isUndefined(Assessment.reinterpret(original, uncertainAssertion).segments[0].disputed)
      const uncertainSubject = yield* range([0.5, 0.7])
      const changed = Assessment.reinterpret(original, uncertainSubject)
      assert.deepEqual<unknown>(changed.segments[0], {
        location: original.segments[0].location,
        applicability: 0.6,
        adherence: 0.1
      })
      assert.isTrue(S.is(Assessment.Assessment)(changed))
    })
  )
})

describe("trait filters", () => {
  it.effect("match a file when any one of the patterns does, hidden files included", () =>
    Effect.gen(function* () {
      const path = yield* S.decodeEffect(GlobPatterns.GlobPatterns)(["**/*.ts", "**/*.js"])
      const content = yield* S.decodeEffect(RegexPatterns.RegexPatterns)(["target", "other"])
      const matchesPath = GlobPatterns.matcher(path)
      const matchesContent = RegexPatterns.matcher(content)
      assert.isTrue(matchesPath("src/a.js"))
      assert.isTrue(matchesPath("src/.hidden.ts"))
      assert.isFalse(matchesPath("src/a.md"))
      assert.isTrue(matchesContent("other"))
      assert.isFalse(matchesContent("neither"))
    })
  )
})

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("evaluation lifecycle", (it) => {
  it.effect("prepares each matched trait once across packs, isolates failures and refreshes evidence", () =>
    Effect.gen(function* () {
      const input = yield* S.decodeEffect(Input)({ path: "a.ts", content: "target" })
      const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision: "openai/example" } })
      const traits = yield* Effect.forEach(
        [
          { name: "dynamic", prelude: "Find callers." },
          { name: "broken", prelude: "Fails." },
          { name: "excluded", prelude: "Skip.", content: "absent" },
          { name: "plain" }
        ],
        (fields) =>
          S.decodeEffect(Trait.Trait)({ ...fields, purpose: "Test", assertion: "Holds." }).pipe(
            Effect.flatMap(ResolvedTrait.make)
          ),
        { concurrency: "unbounded" }
      )
      const saved = yield* Ref.make(TraitsState.empty(config.models.decision, config.threshold))
      const prompts: Array<string> = []
      let generation = 0
      let requests = 0
      const evaluate = (amount?: number) =>
        Evaluation.evaluate().pipe(
          Effect.provideService(Agent, {
            run: ({ permission, prompt }) => {
              assert.strictEqual(permission, "read")
              assert.include(prompt, "a.ts")
              prompts.push(prompt)
              if (String.includes(prompt, "Fails.")) return new AgentError({ message: "Failed." })
              assert.include(prompt, "Find callers.")
              return Effect.succeed(`Evidence ${++generation}`)
            }
          }),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
          Effect.provide([
            Budget.layer(amount),
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: ({ decisions }) => {
                  requests++
                  assert.strictEqual(Record.size(decisions), (requests % 2 === 1 ? 4 : 1) * (generation === 1 ? 2 : 1))
                  assert.deepInclude(decisions["0:dynamic"]?.instructions, { enrichment: `Evidence ${generation}` })
                  assert.notInclude(JSON.stringify(decisions), "Find callers.")
                  if (decisions["0:plain"] !== undefined)
                    assert.notProperty(decisions["0:plain"].instructions, "enrichment")
                  return Effect.succeed({
                    answers: Record.map(decisions, () => ({
                      _tag: "Classify" as const,
                      label: "compliant",
                      probabilities: { compliant: 1, violation: 0, "not-applicable": 0 }
                    })),
                    usage: { inputTokens: 1, outputTokens: 0 }
                  })
                }
              })
            )
          ]),
          Effect.provideService(Segmenter, { segment: () => Stream.fromIterable(Array.makeBy(5, () => ({ input }))) }),
          Effect.provideService(Trait.TraitResolver, { traits: Effect.succeed(traits) }),
          Effect.provideService(InputResolver, {
            paths: Effect.succeed([input.path]),
            read: () => Effect.succeed(input)
          }),
          Effect.provideService(TraitsState.TraitsStateStore, {
            read: Ref.get(saved),
            update: (f) => Ref.update(saved, f)
          })
        )
      const unfunded = yield* evaluate()
      assert.deepEqual<unknown>(
        unfunded.files[input.path]?.traits.dynamic,
        Incomplete.make({ reason: Reason.BudgetExhausted.make({}) })
      )
      assert.isEmpty(prompts)
      for (const round of [1, 2]) {
        const active = new Set<Check>()
        const packs: Array<number> = []
        let total = 0
        let done = 0
        let skipped = 0
        const { files } = yield* evaluate(1).pipe(
          Effect.provideService(CheckProgress, {
            planned: (count) => {
              total = count
            },
            start: (checks) => {
              assert.strictEqual(total, round === 1 ? 15 : 10)
              packs.push(checks.length)
              for (const check of checks) active.add(check)
            },
            finish: (checks) => {
              for (const check of checks) assert.isTrue(active.delete(check))
              done += checks.length
            },
            skip: (count) => {
              skipped += count
            }
          })
        )
        assert.deepEqual(packs, round === 1 ? [8, 2] : [4, 1])
        assert.strictEqual(skipped, 5)
        assert.strictEqual(done + skipped, total)
        assert.strictEqual(active.size, 0)
        const outcomes = files[input.path]?.traits
        assert.strictEqual(outcomes?.dynamic?._tag, "Assessed")
        assert.strictEqual(outcomes?.plain?._tag, "Assessed")
        assert.strictEqual(outcomes?.excluded?._tag, "Excluded")
        assert.deepEqual<unknown>(
          outcomes?.broken,
          Incomplete.make({ reason: Reason.PreludeFailed.make({ message: "Failed." }) })
        )
        assert.lengthOf(prompts, round * 2)
        assert.strictEqual(requests, round * 2)
        const snapshot = yield* Ref.get(saved)
        assert.deepEqual(Record.keys(snapshot.files[input.path]!.traits), ["plain"])
        assert.deepEqual(Record.keys(snapshot.traits), ["plain"])
      }
    })
  )

  it.effect("records an outcome for every assessable pair and reuses current assessments", () =>
    Effect.gen(function* () {
      const decode = S.decodeEffect(Trait.Trait)
      const trait = yield* decode({
        name: "example",
        purpose: "Example",
        assertion: "Check this.",
        path: "**/*.ts",
        content: "target"
      })
      const guidance = yield* decode({ name: "guidance", purpose: "Guidance only.", path: "**/*.md" })
      const resolved = yield* ResolvedTrait.make(trait)
      const advisory = yield* ResolvedTrait.make(guidance)
      const inputs = yield* S.decodeEffect(S.Array(Input))([
        { path: "a.ts", content: "target" },
        { path: "b.ts", content: "other" },
        { path: "c.md", content: "target" }
      ])
      const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({
        models: { decision: "openai/example" },
        concurrency: 1
      })
      const saved = yield* Ref.make(TraitsState.empty(config.models.decision, config.threshold))
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const violating = Effect.succeed({
        answers: {
          "0:example": {
            _tag: "Classify" as const,
            label: "violation",
            probabilities: { compliant: 0.1, violation: 0.9, "not-applicable": 0 }
          }
        },
        usage: { inputTokens: 1, outputTokens: 0 }
      })
      const evaluate = (budget: number | undefined, answer: typeof unavailable | typeof violating, settings = config) =>
        Evaluation.evaluate().pipe(
          Effect.provideService(Agent, { run: () => Effect.die("Unexpected agent call") }),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, settings),
          Effect.provide([
            Budget.layer(budget),
            DefaultSegmenter.layer,
            Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => answer }))
          ]),
          Effect.provideService(Trait.TraitResolver, { traits: Effect.succeed([resolved, advisory]) }),
          Effect.provideService(InputResolver, {
            paths: Effect.succeed(Array.map(inputs, ({ path }) => path)),
            read: (path) =>
              Effect.fromOption(Array.findFirst(inputs, (input) => input.path === path && path !== "c.md")).pipe(
                Effect.orDie
              )
          }),
          Effect.provideService(TraitsState.TraitsStateStore, {
            read: Ref.get(saved),
            update: (f) => Ref.update(saved, f)
          })
        )
      const first = yield* evaluate(1, unavailable)
      assert.deepEqual<unknown>(first.traits, [resolved, advisory])
      assert.deepEqual<unknown>(first.files["a.ts"]?.traits, {
        example: Incomplete.make({ reason: Reason.UnknownError.make({}) })
      })
      assert.deepEqual<unknown>(first.files["b.ts"]?.traits, { example: Excluded.make({ by: "content" }) })
      assert.isUndefined(first.files["c.md"])
      const recorded = yield* Ref.get(saved)
      assert.deepEqual(recorded, TraitsState.empty(first.model, first.threshold))

      const unfunded = yield* evaluate(
        1,
        AiError.make({
          module: "Test",
          method: "decide",
          reason: AiError.UnknownError.make({
            description: "Insufficient credits.",
            http: { response: { status: 402, headers: {} } }
          })
        })
      ).pipe(Effect.flip)
      assert.strictEqual(unfunded._tag, "DecisionModelError")
      assert.include(unfunded.message, "OPENAI_API_KEY")
      assert.include(unfunded.message, "openai said: Insufficient credits.")
      const untouched = yield* Ref.get(saved)
      assert.deepEqual(untouched, recorded)

      const exhausted = yield* evaluate(undefined, violating)
      assert.deepEqual<unknown>(exhausted.files["a.ts"]?.traits, {
        example: Incomplete.make({ reason: Reason.BudgetExhausted.make({}) })
      })
      const assessed = yield* evaluate(1, violating)
      const violated = yield* S.decodeEffect(Assessment.Assessment)({
        segments: [{ applicability: 1, adherence: 0.1 }]
      })
      assert.deepEqual<unknown>(assessed.files["a.ts"]?.traits, {
        example: Assessed.make({ assessment: violated })
      })
      const kept = yield* Ref.get(saved)
      assert.deepEqual<unknown>(kept.files["a.ts"]?.traits, { example: violated })

      const target = yield* Digest.digest(S.String)("target")
      const failed = { segments: [{ applicability: 1, adherence: 0.1 }] } as const
      const state = yield* S.decodeEffect(TraitsState.TraitsState)({
        model: "openai/example",
        threshold,
        traits: { example: resolved.digest },
        files: {
          "a.ts": { digest: target, traits: { example: failed } },
          "c.md": { digest: target, traits: { example: failed } },
          "unselected.ts": { digest: target, traits: { example: failed } }
        }
      })
      yield* Ref.set(saved, state)
      const second = yield* evaluate(0, unavailable, { ...config, concurrency: 4 })
      const stored = yield* pipe(failed, S.decodeEffect(Assessment.Assessment))
      assert.deepEqual<unknown>(second.files["a.ts"]?.traits, {
        example: Assessed.make({ assessment: stored })
      })
      assert.isUndefined(second.files["c.md"])
      assert.isUndefined(second.files["unselected.ts"])
      const snapshot = yield* Ref.get(saved)
      assert.deepEqual<unknown>(snapshot, {
        model: assessed.model,
        threshold,
        traits: { example: resolved.digest },
        files: { "a.ts": state.files["a.ts"] }
      })

      for (const decision of ["openai/other", "openrouter/example"] as const) {
        const settings = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision } })
        yield* Ref.set(saved, snapshot)
        const changed = yield* evaluate(0, unavailable, settings)
        assert.notDeepEqual(changed.model, assessed.model)
        assert.strictEqual(changed.files["a.ts"]?.traits.example?._tag, "Incomplete")
        const cleared = yield* Ref.get(saved)
        assert.deepEqual(cleared.files, {})
      }
      yield* Ref.set(saved, snapshot)
      const revised = yield* pipe([0.7, 0.8] as const, S.decodeEffect(Threshold))
      const rescored = yield* evaluate(0, unavailable, {
        ...config,
        threshold: revised
      })
      const refreshed = yield* Ref.get(saved)
      assert.deepEqual(refreshed.threshold, revised)
      assert.deepEqual(rescored.threshold, revised)
      assert.deepEqual(refreshed.files, snapshot.files)
      assert.deepEqual(rescored.model, assessed.model)
    })
  )

  it.effect("preserves newer files, traits, models and cutoffs saved during confirmation", () =>
    Effect.gen(function* () {
      const source = WorkspacePath.make("file.ts")
      const name = Trait.TraitName.make("example")
      const assessment = { segments: [{ applicability: 1, adherence: 0.1 }] } as const
      const before = yield* S.decodeEffect(Evaluation.Evaluation)({
        model: "openai/example",
        threshold,
        traits: [{ digest, trait: { name, purpose: "Example", assertion: "Check this." } }],
        files: { [source]: { digest, traits: { [name]: { _tag: "Assessed", assessment } } } }
      })
      const changed = String.repeat("b", 64)
      for (const [fileDigest, traitDigest, model, savedThreshold = threshold] of [
        [changed, digest, "openai/example"],
        [digest, changed, "openai/example"],
        [digest, digest, "openai/other"],
        [digest, digest, "openai/example", [0.05, 0.1]]
      ] as const) {
        const current = yield* S.decodeEffect(TraitsState.TraitsState)({
          model,
          threshold: savedThreshold,
          traits: { [name]: traitDigest },
          files: { [source]: { digest: fileDigest, traits: { [name]: assessment } } }
        })
        const saved = yield* Ref.make(current)
        yield* Evaluation.applyDisputes(before, [
          { path: source, trait: name, reason: Assessment.DisputeReason.make("Old evidence") }
        ]).pipe(
          Effect.provideService(TraitsState.TraitsStateStore, {
            read: Ref.get(saved),
            update: (f) => Ref.update(saved, f)
          })
        )
        const after = yield* Ref.get(saved)
        assert.deepEqual(after, current)
        assert.isUndefined(after.files[source]?.traits[name]?.segments[0].disputed)
      }
    })
  )

  it.effect("accepts only the disputed segment without spending and invalidates it on file or trait changes", () =>
    Effect.gen(function* () {
      const input = yield* S.decodeEffect(Input)({ path: "a.ts", content: "ab" })
      const segments = yield* S.decodeEffect(S.Array(Segment))([
        { input, offsets: { start: 0, end: 1 } },
        { input, offsets: { start: 1, end: 2 } }
      ])
      const trait = yield* S.decodeEffect(Trait.Trait)({
        name: "example",
        purpose: "Example",
        assertion: "Check this."
      })
      const resolved = yield* ResolvedTrait.make(trait)
      const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision: "openai/example" } })
      const saved = yield* Ref.make(TraitsState.empty(config.models.decision, config.threshold))
      let requests = 0
      const provide = (amount?: number, source = input, version = resolved) =>
        Effect.provide([
          Layer.succeed(Agent, { run: () => Effect.die("Unexpected agent call") }),
          Layer.succeed(TraitsConfig.CurrentTraitsConfig, config),
          Layer.succeed(Segmenter, { segment: () => Stream.fromIterable(segments) }),
          Layer.succeed(Trait.TraitResolver, { traits: Effect.succeed([version]) }),
          Layer.succeed(InputResolver, {
            paths: Effect.succeed([input.path]),
            read: () => Effect.succeed(source)
          }),
          Layer.succeed(TraitsState.TraitsStateStore, {
            read: Ref.get(saved),
            update: (f) => Ref.update(saved, f)
          }),
          Budget.layer(amount),
          Layer.effect(
            DecisionModel.DecisionModel,
            DecisionModel.make({
              decide: ({ decisions }) => {
                requests++
                assert.strictEqual(Record.size(decisions), 2)
                return Effect.succeed({
                  answers: Record.map(decisions, () => ({
                    _tag: "Classify" as const,
                    label: "violation",
                    probabilities: { compliant: 0, violation: 1, "not-applicable": 0 }
                  })),
                  usage: { inputTokens: 1, outputTokens: 0 }
                })
              }
            })
          )
        ])
      const before = yield* Evaluation.evaluate().pipe(provide(1))
      const original = yield* Ref.get(saved)
      const file = original.files[input.path]!
      const finding = file.traits[trait.name]!.segments[1]!
      const location = finding.location
      assert.isDefined(location)
      const disputes = [
        { path: input.path, trait: trait.name, location, reason: Assessment.DisputeReason.make("Encoded value") }
      ]
      const verify = Evaluation.verifyFixes(before, disputes)
      const verified = yield* verify.pipe(provide(0))
      assert.deepEqual(verified.accepted, disputes)
      const cached = yield* Evaluation.evaluate().pipe(provide(0))
      assert.strictEqual(requests, 1)
      const updated = (yield* Ref.get(saved)).files[input.path]!.traits[trait.name]!
      assert.deepEqual<unknown>(updated.segments[1], { ...finding, disputed: "Encoded value" })
      const outcome = cached.files[input.path]?.traits[trait.name]
      assert.strictEqual(outcome?._tag, "Assessed")
      assert.lengthOf(Array.filter(updated.segments, Assessment.violates(cached.threshold)), 1)
      const segment = yield* S.encodeEffect(Assessment.SegmentAssessment)(finding)
      const partial = yield* S.decodeEffect(Evaluation.Evaluation)({
        model: "openai/example",
        threshold,
        traits: [resolved],
        files: {
          [input.path]: {
            digest: file.digest,
            traits: {
              example: {
                _tag: "Incomplete",
                reason: { _tag: "BudgetExhausted" },
                partial: { segments: [segment] }
              }
            }
          }
        }
      })
      const repeated = yield* Evaluation.applyDisputes(cached, disputes).pipe(provide(0))
      assert.isEmpty(repeated.accepted)
      const superseded = yield* Evaluation.verifyFixes(partial, disputes).pipe(provide(0))
      assert.isEmpty(superseded.accepted)
      assert.deepEqual(superseded.evaluation.files, cached.files)
      yield* Ref.set(saved, TraitsState.empty(before.model, before.threshold))
      const confirmed = yield* Evaluation.applyDisputes(partial, disputes).pipe(provide(0))
      const afterConfirmation = yield* Ref.get(saved)
      assert.deepEqual(afterConfirmation, TraitsState.empty(before.model, before.threshold))
      assert.strictEqual(requests, 1)
      const retried = yield* Evaluation.verifyFixes(partial, disputes).pipe(provide(0))
      assert.deepEqual(confirmed.accepted, disputes)
      assert.deepEqual(retried.accepted, disputes)
      assert.deepEqual(confirmed.evaluation.files, retried.evaluation.files)
      assert.deepEqual<unknown>(
        retried.evaluation.files[input.path]?.traits.example,
        Incomplete.make({
          reason: Reason.BudgetExhausted.make({}),
          partial: { segments: [updated.segments[1]!] }
        })
      )
      const changed = yield* verify.pipe(provide(0, { ...input, content: "ac" }))
      assert.isEmpty(changed.accepted)
      assert.strictEqual(changed.evaluation.files[input.path]?.traits[trait.name]?._tag, "Incomplete")
      const revised = yield* ResolvedTrait.make({ ...trait, assertion: "Revised" })
      const refreshed = yield* verify.pipe(provide(0, input, revised))
      assert.isEmpty(refreshed.accepted)
      assert.strictEqual(refreshed.evaluation.files[input.path]?.traits[trait.name]?._tag, "Incomplete")
    })
  )

  it.effect("refreshes input and trait paths between evaluations under the same services", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const trait = (name: string) => `---\nname: ${name}\npurpose: Example\nassertion: Check this.\n---\n`
      const root = yield* TempRepo.make({ "a.ts": "example", "traits/first.md": trait("first") })
      yield* Effect.gen(function* () {
        const before = yield* Evaluation.evaluateFromFs()
        assert.deepEqual(Record.keys(before.files), ["a.ts"])
        yield* fs.rename(`${root}/a.ts`, `${root}/b.ts`)
        yield* TempRepo.write(root, "traits/second.md", trait("second"))
        const { evaluation: after, accepted } = yield* Evaluation.verifyFixes(before, []).pipe(Evaluation.fromFs)
        assert.isEmpty(accepted)
        assert.deepEqual(Record.keys(after.files), ["b.ts"])
        assert.deepEqual(Record.keys(after.files["b.ts"]!.traits), ["first", "second"])
      }).pipe(
        Effect.provide(TempRepo.layer(root, { include: ["*.ts"] })),
        Effect.provideService(Agent, { run: () => Effect.die("Unexpected agent call") }),
        Effect.provideService(TraitsState.TraitsStateStore, {
          read: Effect.undefined,
          update: () => Effect.void
        }),
        Effect.provide([
          Budget.layer(),
          DefaultSegmenter.layer,
          Layer.effect(
            DecisionModel.DecisionModel,
            DecisionModel.make({ decide: () => Effect.die("Unexpected request") })
          )
        ])
      )
    })
  )

  it.effect("checks every file against a trait that has no filters", () =>
    Effect.gen(function* () {
      const open = yield* S.decodeEffect(Trait.Trait)({
        name: "open",
        purpose: "Example",
        assertion: "Check this."
      }).pipe(Effect.flatMap(ResolvedTrait.make))
      const inputs = yield* S.decodeEffect(S.Array(Input))([
        { path: "a.ts", content: "target" },
        { path: "docs/.hidden.md", content: "other" }
      ])
      const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision: "openai/example" } })
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const { files } = yield* Evaluation.evaluate().pipe(
        Effect.provideService(Agent, { run: () => Effect.die("Unexpected agent call") }),
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provide([
          Budget.layer(1),
          DefaultSegmenter.layer,
          Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => unavailable }))
        ]),
        Effect.provideService(Trait.TraitResolver, { traits: Effect.succeed([open]) }),
        Effect.provideService(InputResolver, {
          paths: Effect.succeed(Array.map(inputs, ({ path }) => path)),
          read: (path) => Effect.fromOption(Array.findFirst(inputs, (input) => input.path === path)).pipe(Effect.orDie)
        }),
        Effect.provideService(TraitsState.TraitsStateStore, {
          read: Effect.undefined,
          update: () => Effect.void
        })
      )
      const unassessed = { open: Incomplete.make({ reason: Reason.UnknownError.make({}) }) }
      assert.deepEqual<unknown>(files["a.ts"]?.traits, unassessed)
      assert.deepEqual<unknown>(files["docs/.hidden.md"]?.traits, unassessed)
    })
  )
})

describe("segment results", () => {
  it.effect("reads the model's answers and folds them into one outcome per trait", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "target" }, S.decodeEffect(Input))
      const read = (compliant: number, violation: number, inapplicable: number) =>
        segmentResultFromOutcome(
          { input },
          Result.succeed({
            _tag: "Classify",
            label: "violation",
            probabilities: { compliant, violation, "not-applicable": inapplicable }
          })
        )
      const violated = yield* read(0.1, 0.9, 0)
      const lower = yield* read(0.05, 0.4, 0.55)
      assert.isTrue(Result.isSuccess(lower))
      if (Result.isSuccess(lower)) assert.strictEqual(Assessment.verdict(threshold, lower.success), "applicability")
      const below = yield* read(0.025, 0.225, 0.75)
      assert.deepEqual<unknown>(below, Result.succeed({ applicability: 0.25, adherence: 0.1 }))
      const uncertain = yield* read(0.05, 0.45, 0.5)
      assert.deepEqual<unknown>(uncertain, Result.succeed({ applicability: 0.5, adherence: 0.1 }))
      const inapplicable = yield* read(0, 0, 1)
      const unreadable = yield* read(Number.NaN, 0.5, 0)
      const missing = yield* segmentResultFromOutcome({ input }, undefined)
      assert.deepEqual<unknown>(violated, Result.succeed({ applicability: 1, adherence: 0.1 }))
      assert.deepEqual<unknown>(inapplicable, Result.succeed({ applicability: 0 }))
      assert.deepEqual(unreadable, SegmentResult.invalid)
      assert.deepEqual(missing, SegmentResult.invalid)
      const assessment = yield* pipe(
        { segments: [{ applicability: 1, adherence: 0.1 }, { applicability: 0 }] },
        S.decodeEffect(Assessment.Assessment)
      )
      const partial = yield* pipe(
        { segments: [{ applicability: 1, adherence: 0.1 }] },
        S.decodeEffect(Assessment.Assessment)
      )
      assert.deepEqual<unknown>(Evaluation.fromSegmentResults([violated, inapplicable]), Assessed.make({ assessment }))
      assert.deepEqual<unknown>(
        Evaluation.fromSegmentResults([violated, SegmentResult.budgetExhausted, unreadable]),
        Incomplete.make({ reason: Reason.BudgetExhausted.make({}), partial })
      )
      assert.deepEqual<unknown>(
        Evaluation.fromSegmentResults([]),
        Incomplete.make({ reason: Reason.InvalidModelResponse.make({}) })
      )
    })
  )
})
