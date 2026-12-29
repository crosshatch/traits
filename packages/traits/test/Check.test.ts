import { NodeServices } from "@effect/platform-node"
import { assert, describe, it, layer } from "@effect/vitest"
import {
  Array,
  Cause,
  Effect,
  Exit,
  FileSystem,
  Layer,
  pipe,
  Record,
  Result,
  Schema as S,
  Stream,
  String
} from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import { Agent, AgentError, AgentErrorReason } from "../Agent/index.ts"
import { AllowanceStore, Spend } from "../Allowance/index.ts"
import * as Assessment from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import { Database, DatabaseError } from "../Database/index.ts"
import { DecisionPolicy } from "../Decision/index.ts"
import { GitRoot } from "../Git/index.ts"
import { InputPolicy } from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import { Dismissal } from "../Review/index.ts"
import {
  Threshold,
  Digest,
  GlobPatterns,
  Input,
  PositionRange,
  Reason,
  RegexPatterns,
  Money,
  WorkspacePath
} from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { Segment } from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { SegmentRow, T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestTrait from "./TestTrait.ts"

const digest = Digest.Digest.make(String.repeat("a", 64))

const noRulings: TraitsLock.TraitsLock = { enabled: {}, disabled: {} }

const distinct = (decisions: Record<string, unknown>) =>
  Effect.succeed({
    answers: Record.map(decisions, () => ({
      _tag: "Classify" as const,
      label: "distinct",
      probabilities: { duplicate: 0, contradiction: 0, overlap: 0, distinct: 1 }
    })),
    metadata: { cost: 0 },
    usage: { inputTokens: 1, outputTokens: 0 }
  })

/** Validate the way the state and report are decoded, where an unknown key is an error. */
const accepts = (schema: Parameters<typeof S.decodeUnknownExit>[0]) => {
  const decode = S.decodeUnknownExit(schema, { onExcessProperty: "error" })
  return (value: S.Json) => Exit.isSuccess(decode(value))
}

describe("check results", () => {
  it("requires canonical workspace-relative paths for input and trait keys", () => {
    const valid = S.is(WorkspacePath)
    const excluded = { _tag: "Excluded", by: "content" }
    assert.isTrue(valid(".config/a.ts"))
    for (const path of ["", ".", "..", "./a", "a/../b", "a//b", "a/", "/a", "C:/a", "a\\b"]) {
      assert.isFalse(valid(path))
      assert.isFalse(
        pipe(
          {
            context: {
              model: "openrouter/example",
              threshold: Threshold.standard,
              traits: [
                {
                  pin: { path: "traits/example.md", digest },
                  content: { name: "example", purpose: "Example" }
                }
              ]
            },
            files: { [path]: { read: { _tag: "Read", digest }, traits: { "traits/example.md": excluded } } }
          },
          accepts(Check.CheckResult)
        )
      )
    }
    assert.isTrue(
      pipe({ read: { _tag: "Read", digest }, traits: { "traits/example.md": excluded } }, accepts(Check.FileResult))
    )
    assert.isFalse(
      pipe({ read: { _tag: "Read", digest }, traits: { "../example.md": excluded } }, accepts(Check.FileResult))
    )
    assert.isFalse(pipe({ read: { _tag: "Read", digest }, traits: {} }, accepts(Check.FileResult)))
  })

  it("accepts snapshots with repeated names at distinct paths", () => {
    const source = (path: string) => ({
      pin: { path, digest },
      content: { name: "same", purpose: "Example" }
    })
    const valid = accepts(Check.CheckResult)
    const run = (...paths: Array<string>) => ({
      context: { model: "openrouter/example", threshold: Threshold.standard, traits: Array.map(paths, source) },
      files: {}
    })
    assert.isTrue(valid(run("traits/a.md")))
    assert.isTrue(valid(run("traits/a.md", "traits/b.md")))
  })

  it("rejects unknown and duplicate trait paths even when the names are distinct", () => {
    const file = { path: "traits/shared.md", digest }
    const source = (name: string) => ({ pin: file, content: { name, purpose: "Example" } })
    const valid = accepts(Check.CheckResult)
    const context = { model: "openrouter/example", threshold: Threshold.standard, traits: [source("example")] }
    const files = (key: string) => ({
      "file.ts": {
        read: { _tag: "Read", digest },
        traits: { [key]: { _tag: "Excluded", by: "content" } }
      }
    })
    assert.isTrue(valid({ context, files: files(file.path) }))
    assert.isFalse(valid({ context, files: files("example") }))
    assert.isFalse(
      valid({ context: { ...context, traits: [source("example"), source("other")] }, files: files(file.path) })
    )
  })

  it("gives every trait and file pair exactly one tagged outcome", () => {
    const valid = S.is(Check.TraitResult)
    const assessment = { segments: [{ scores: TestScores.make(1, 0.4) }] }
    assert.isTrue(valid({ _tag: "Excluded", by: "content" }))
    assert.isTrue(valid({ _tag: "Assessed", assessment }))
    assert.isTrue(valid({ _tag: "Incomplete", reason: { _tag: "AllowanceExhausted" } }))
    assert.isTrue(valid({ _tag: "Incomplete", reason: { _tag: "ModelTimeout" }, partial: assessment }))
    assert.isFalse(valid({}))
    assert.isFalse(valid({ by: "path" }))
    assert.isFalse(valid({ _tag: "Assessed", assessment: { segments: [] } }))
    assert.isFalse(valid({ _tag: "Assessed", ...assessment }))
    assert.isFalse(valid({ _tag: "Incomplete", reason: "Allowance exhausted." }))
  })

  it("checks dismissals against the check threshold for complete and partial assessments", () => {
    const valid = accepts(Check.CheckResult)
    const assessment = { segments: [{ scores: TestScores.make(1, 0.5), dismissed: "Evidence" }] }
    for (const example of [
      { _tag: "Assessed", assessment },
      { _tag: "Incomplete", reason: { _tag: "AllowanceExhausted" }, partial: assessment }
    ]) {
      const run = (threshold: readonly [number, number]) => ({
        context: {
          model: "openrouter/example",
          threshold,
          traits: [{ pin: { path: "traits/example.md", digest }, content: { name: "example", purpose: "Example" } }]
        },
        files: {
          "file.ts": { read: { _tag: "Read", digest }, traits: { "traits/example.md": example } }
        }
      })
      assert.isTrue(valid(run([0.6, 0.7])))
      assert.isFalse(valid(run(Threshold.standard)))
    }
  })

  it("requires applicability and enforces conditional conformance on each segment", () => {
    const valid = accepts(Assessment.SegmentAssessment)
    assert.isFalse(valid({}))
    assert.isFalse(valid({ scores: { conformance: 0.7 } }))
    assert.isFalse(valid({ scores: { applicability: 0.1 } }))
    assert.isFalse(valid({ scores: { ...TestScores.make(0), conformance: 0 } }))
    assert.isFalse(valid({ scores: { applicability: 1, conformance: 0.5 } }))
    assert.isTrue(valid({ scores: TestScores.make(0) }))
    assert.isTrue(valid({ scores: TestScores.make(0.1, 0) }))
    assert.isTrue(valid({ scores: TestScores.make(1, 1) }))
  })

  it.effect("keeps conditional conformance below the subject cutoff and judges only applicable segments", () =>
    Effect.gen(function* () {
      const valid = S.is(Assessment.Assessment)
      assert.isTrue(valid({ segments: [{ scores: TestScores.make(0.2, 0.9) }] }))
      assert.isFalse(valid({ segments: [{ scores: TestScores.make(1, 1.1) }] }))
      assert.isFalse(valid({ segments: [{ scores: TestScores.make(1, 0.1), dismissed: " " }] }))
      const assessment = yield* pipe(
        {
          segments: [
            { scores: TestScores.make(0.49, 0.1) },
            { scores: TestScores.make(0.55, 0.5) },
            { location: "2:1-4:5", scores: TestScores.make(1, 0.44) }
          ]
        },
        S.decodeEffect(Assessment.Assessment)
      )
      const outcome = Check.TraitResult.cases.Assessed.make({ assessment })
      const json = yield* pipe(outcome, JsonString.encode(Check.TraitResult))
      const saved = yield* pipe(json, JsonString.decode(Check.TraitResult))
      assert.deepEqual<unknown>(saved, Check.TraitResult.cases.Assessed.make({ assessment }))
      const suspicious = Array.filter(assessment.segments, Assessment.isSuspicious(Threshold.standard))
      assert.deepEqual<unknown>(suspicious, [
        { location: { start: { line: 2, column: 1 }, end: { line: 4, column: 5 } }, scores: TestScores.make(1, 0.44) }
      ])
    })
  )
})

describe("shared cutoff pair", () => {
  it.effect("validates the interval and applies it to the subject first, then the assertion", () =>
    Effect.gen(function* () {
      const models = { decision: "openrouter/example" } as const
      const decode = S.decodeEffect(TraitsConfig.TraitsConfig)
      const config = yield* decode({ models })
      assert.deepEqual<unknown>(config.threshold, [0.45, 0.55])
      const custom = yield* decode({ models, threshold: [0.5, 0.5] })
      const valid = accepts(TraitsConfig.TraitsConfig)
      for (const invalid of [[-0.1, 0.5], [0.6, 0.4], [0, 2], [0.2], [0.2, 0.3, 0.4], 0.5]) {
        assert.isFalse(valid({ models, threshold: invalid }))
      }
      const score = S.decodeEffect(Assessment.SegmentAssessment)
      for (const [applicability, conformance, result] of [
        [0.44, 0.5, Assessment.Verdict.cases.NotApplicable.make({})],
        [0.45, 0.1, Assessment.Verdict.cases.Uncertain.make({ reason: "applicability" })],
        [0.5, 0.5, Assessment.Verdict.cases.Uncertain.make({ reason: "applicability" })],
        [0.55, 0.44, Assessment.Verdict.cases.Suspicion.make({})],
        [0.55, 0.45, Assessment.Verdict.cases.Uncertain.make({ reason: "conformance" })],
        [0.9, 0.5, Assessment.Verdict.cases.Uncertain.make({ reason: "conformance" })],
        [1, 0.55, Assessment.Verdict.cases.Conforming.make({})]
      ] as const) {
        const segment = yield* score({ scores: TestScores.make(applicability, conformance) })
        assert.deepEqual<unknown>(Assessment.verdict(Threshold.standard, segment), result)
        assert.strictEqual(pipe(segment, Assessment.isSuspicious(Threshold.standard)), result._tag === "Suspicion")
        assert.strictEqual(
          pipe(segment, Assessment.isSuspicious(custom.threshold)),
          applicability >= 0.5 && conformance < 0.5
        )
      }
      const dismissed = yield* score({ scores: TestScores.make(1, 0.1), dismissed: "Fixture" })
      assert.deepEqual(
        Assessment.verdict(Threshold.standard, dismissed),
        Assessment.Verdict.cases.Dismissed.make({ reason: Reason.make("Fixture") })
      )
      assert.isFalse(pipe(dismissed, Assessment.isSuspicious(Threshold.standard)))
      const unconditional = yield* score({ scores: TestScores.make(1, 0.5) })
      assert.deepEqual(
        Assessment.verdict(Threshold.standard, unconditional),
        Assessment.Verdict.cases.Uncertain.make({ reason: "conformance" })
      )
      assert.deepEqual(
        Assessment.verdict(custom.threshold, unconditional),
        Assessment.Verdict.cases.Conforming.make({})
      )
    })
  )
})

describe("trait filters", () => {
  it.effect("match a file when any one of the patterns does, hidden files included", () =>
    Effect.gen(function* () {
      const path = yield* pipe(["**/*.ts", "**/*.js"], S.decodeEffect(GlobPatterns.GlobPatterns))
      const content = yield* pipe(["target", "other"], S.decodeEffect(RegexPatterns.RegexPatterns))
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

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("check lifecycle", (it) => {
  it.effect("prepares each matched trait once across packs, isolates failures and refreshes evidence", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "target" }, S.decodeEffect(Input))
      const config = yield* pipe(
        { models: { decision: "openrouter/example" }, include: [input.path] },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const traits = yield* Effect.forEach(
        [
          { name: "dynamic", prelude: "Find callers." },
          { name: "broken", prelude: "Fails." },
          { name: "excluded", prelude: "Skip.", content: "absent" },
          { name: "plain" }
        ],
        (fields) =>
          pipe(
            { ...fields, purpose: "Test", assertion: "Holds." },
            S.decodeEffect(Trait.Trait),
            Effect.flatMap(TestTrait.resolve)
          ),
        { concurrency: "unbounded" }
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: Array.map(traits, (trait) => trait.content), inputs: [input] })
      const state = yield* Layer.build(TempAllowance.layer())
      const saved = TestDatabase.assessments.pipe(Effect.provide(state))
      const prompts: Array<string> = []
      let generation = 0
      let requests = 0
      const emptyReply = AgentError.make({ reason: AgentErrorReason.cases.EmptyReply.make({}) })
      const runCheck = (failure: AgentError | Cause.TimeoutError = emptyReply) =>
        Check.check.pipe(
          Effect.provideService(
            Agent,
            TestAgent.make((prompt) => {
              assert.include(prompt, "a.ts")
              prompts.push(prompt)
              if (String.includes(prompt, "Fails.")) {
                return failure
              }
              assert.include(prompt, "Find callers.")
              return Effect.succeed(`Evidence ${++generation}`)
            })
          ),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
          Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
          Effect.provide(
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: ({ decisions }) => {
                  if (decisions.c0 !== undefined) {
                    return distinct(decisions)
                  }
                  requests++
                  assert.strictEqual(Record.size(decisions), (requests % 2 === 1 ? 4 : 1) * (generation === 1 ? 2 : 1))
                  assert.deepInclude(decisions.s0_t0?.instructions, { enrichment: `Evidence ${generation}` })
                  // oxlint-disable-next-line effecttsgo/global-json -- A synchronous assertion over decoded test data.
                  assert.notInclude(JSON.stringify(decisions), "Find callers.")
                  if (decisions.s0_t1 !== undefined) {
                    assert.notProperty(decisions.s0_t1.instructions, "enrichment")
                  }
                  return Effect.succeed({
                    answers: Record.map(decisions, () => ({
                      _tag: "Classify" as const,
                      label: "conforming",
                      probabilities: { conforming: 1, violating: 0, "not-applicable": 0 }
                    })),
                    metadata: { cost: 1 },
                    usage: { inputTokens: 1, outputTokens: 0 }
                  })
                }
              })
            )
          ),
          Effect.provideService(Segmenter, { segment: () => Stream.fromIterable(Array.makeBy(5, () => ({ input }))) }),
          Effect.provideService(GitRoot, { root, main: undefined }),
          Effect.provide(state)
        )
      const invalid = yield* TempAllowance.reset(Money.Usd.make(1)).pipe(
        Effect.andThen(AllowanceStore.record(Spend.Spend.make({ requests: 1 }))),
        Effect.andThen(Database.use((db) => db.update(T.usage).set({ input: -1 }))),
        Effect.andThen(runCheck()),
        Effect.provide(state),
        Effect.flip
      )
      assert.instanceOf(invalid, DatabaseError)
      assert.strictEqual(invalid.reason._tag, "InvalidData")
      yield* TestDatabase.seedDistinctComparisons.pipe(
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(state)
      )
      const unfunded = yield* TempAllowance.reset(undefined).pipe(Effect.andThen(runCheck()), Effect.provide(state))
      assert.deepEqual<unknown>(
        unfunded.files[input.path]?.traits["traits/dynamic.md"],
        Check.TraitResult.cases.Incomplete.make({
          reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
        })
      )
      assert.isEmpty(prompts)
      for (const round of [1, 2]) {
        const active = new Set<Check.Check>()
        const packs: Array<number> = []
        let total = 0
        let done = 0
        let skipped = 0
        const failure = round === 1 ? emptyReply : new Cause.TimeoutError("Timed out")
        const { files } = yield* TempAllowance.reset(Money.Usd.make(10)).pipe(
          Effect.andThen(runCheck(failure)),
          Effect.provide(state),
          Effect.provideService(Check.CheckProgress, {
            planned: (count) => {
              total = count
            },
            start: (checks) => {
              assert.strictEqual(total, round === 1 ? 15 : 10)
              packs.push(checks.length)
              for (const check of checks) {
                active.add(check)
              }
            },
            finish: (checks) => {
              for (const check of checks) {
                assert.isTrue(active.delete(check))
              }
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
        assert.strictEqual(outcomes?.["traits/dynamic.md"]?._tag, "Assessed")
        assert.strictEqual(outcomes?.["traits/plain.md"]?._tag, "Assessed")
        assert.strictEqual(outcomes?.["traits/excluded.md"]?._tag, "Excluded")
        assert.deepEqual<unknown>(
          outcomes?.["traits/broken.md"],
          Check.TraitResult.cases.Incomplete.make({
            reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.PreludeFailed.make({
              reason:
                round === 1
                  ? Assessment.PreludeFailureReason.PreludeFailureReason.cases.EmptyReply.make({})
                  : Assessment.PreludeFailureReason.PreludeFailureReason.cases.Timeout.make({})
            })
          })
        )
        assert.lengthOf(prompts, round * 2)
        assert.strictEqual(requests, round * 2)
        const rows = yield* saved
        assert.deepEqual(
          Array.map(rows, (row) => [row.path, row.criteriaDigest]),
          [[input.path, traits[3]?.pin.digest]]
        )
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
      const resolved = yield* TestTrait.resolve(trait)
      const advisory = yield* TestTrait.resolve(guidance)
      const inputs = yield* pipe(
        [
          { path: "a.ts", content: "target" },
          { path: "b.ts", content: "other" },
          { path: "c.md", content: "target" }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        {
          models: { decision: "openrouter/example" },
          include: Array.map(inputs, (input) => input.path),
          concurrency: 1
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [trait, guidance], inputs })
      const state = yield* Layer.build(TempAllowance.layer())
      const saved = TestDatabase.assessments.pipe(Effect.provide(state))
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const suspicious = Effect.succeed({
        answers: {
          s0_t0: {
            _tag: "Classify" as const,
            label: "violating",
            probabilities: { conforming: 0.1, violating: 0.9, "not-applicable": 0 }
          }
        },
        metadata: { cost: 1 },
        usage: { inputTokens: 1, outputTokens: 0 }
      })
      const runCheck = ({
        allowance,
        answer,
        settings = config
      }: {
        readonly allowance: Money.UsdLimit | undefined
        readonly answer: typeof unavailable | typeof suspicious
        readonly settings?: typeof config
      }) =>
        TempAllowance.reset(allowance).pipe(
          Effect.andThen(Check.check),
          Effect.provideService(Agent, TestAgent.unexpected),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, settings),
          Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
          Effect.provide([
            DefaultSegmenter.layer,
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: ({ decisions }) => (decisions.c0 === undefined ? answer : distinct(decisions))
              })
            )
          ]),
          Effect.provideService(GitRoot, { root, main: undefined }),
          Effect.provide(state)
        )
      const first = yield* runCheck({ allowance: Money.Usd.make(1), answer: unavailable })
      assert.deepEqual<unknown>(first.context.traits, [resolved, advisory])
      assert.deepEqual<unknown>(first.files["a.ts"]?.traits, {
        "traits/example.md": Check.TraitResult.cases.Incomplete.make({
          reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.UnknownError.make({})
        })
      })
      assert.deepEqual<unknown>(first.files["b.ts"]?.traits, {
        "traits/example.md": Check.TraitResult.cases.Excluded.make({ by: "content" })
      })
      assert.deepEqual<unknown>(
        first.files["c.md"],
        Check.FileResult.make({
          read: Check.FileRead.cases.Unread.make({}),
          traits: { "traits/example.md": Check.TraitResult.cases.Excluded.make({ by: "path" }) }
        })
      )
      const recorded = yield* saved
      assert.isEmpty(recorded)

      const unfunded = yield* runCheck({
        allowance: Money.Usd.make(1),
        answer: AiError.make({
          module: "Test",
          method: "decide",
          reason: AiError.UnknownError.make({
            description: "Insufficient credits.",
            http: { response: { status: 402, headers: {} } }
          })
        })
      }).pipe(Effect.flip)
      assert.strictEqual(unfunded._tag, "ProviderError")
      assert.include(unfunded.message, "OPENROUTER_API_KEY")
      assert.include(unfunded.message, "openrouter said: Insufficient credits.")
      const untouched = yield* saved
      assert.isEmpty(untouched)

      const exhausted = yield* runCheck({ allowance: undefined, answer: suspicious })
      assert.deepEqual<unknown>(exhausted.files["a.ts"]?.traits, {
        "traits/example.md": Check.TraitResult.cases.Incomplete.make({
          reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
        })
      })
      const assessed = yield* runCheck({ allowance: Money.Usd.make(1), answer: suspicious })
      const failed = {
        segments: [
          {
            scores: {
              applicability: 1,
              conformance: 0.1,
              probabilities: { conforming: 0.1, violating: 0.9, "not-applicable": 0 }
            }
          }
        ]
      } as const
      const suspected = yield* pipe(failed, S.decodeEffect(Assessment.Assessment))
      assert.deepEqual<unknown>(assessed.files["a.ts"]?.traits, {
        "traits/example.md": Check.TraitResult.cases.Assessed.make({ assessment: suspected })
      })
      const target = yield* pipe("target", Digest.fromJson(S.String))
      const row = {
        model: "openrouter/example",
        fileDigest: target,
        criteriaDigest: resolved.pin.digest,
        assessment: failed
      }
      const kept = yield* saved
      assert.deepEqual<unknown>(kept, [{ path: "a.ts", ...row }])

      const snapshot = Array.map(["a.ts", "c.md", "unselected.ts"], (path) => ({ path, ...row }))
      yield* TestDatabase.seed(snapshot).pipe(Effect.provide(state))
      yield* TestDatabase.seedDistinctComparisons.pipe(
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(state)
      )
      const second = yield* runCheck({
        allowance: undefined,
        answer: unavailable,
        settings: { ...config, concurrency: 4 }
      })
      const stored = yield* pipe(failed, S.decodeEffect(Assessment.Assessment))
      assert.deepEqual<unknown>(second.files["a.ts"]?.traits, {
        "traits/example.md": Check.TraitResult.cases.Assessed.make({ assessment: stored })
      })
      assert.deepEqual(second.files["c.md"], first.files["c.md"])
      assert.isUndefined(second.files["unselected.ts"])
      const unchanged = yield* saved
      assert.deepEqual<unknown>(unchanged, snapshot)

      for (const [decision, allowance] of [
        ["openrouter/other", Money.Usd.make(1)],
        ["openai/example", Money.Unlimited]
      ] as const) {
        const settings = yield* pipe({ models: { decision } }, S.decodeEffect(TraitsConfig.TraitsConfig))
        const changed = yield* runCheck({ allowance, answer: unavailable, settings })
        assert.notDeepEqual(changed.context.model, assessed.context.model)
        assert.strictEqual(changed.files["a.ts"]?.traits["traits/example.md"]?._tag, "Incomplete")
      }
      const revised = yield* pipe([0.7, 0.8] as const, S.decodeEffect(Threshold.Threshold))
      const rescored = yield* runCheck({
        allowance: undefined,
        answer: unavailable,
        settings: {
          ...config,
          threshold: revised
        }
      })
      const refreshed = yield* saved
      assert.deepEqual<unknown>(refreshed, snapshot)
      assert.deepEqual(rescored.context.threshold, revised)
      assert.deepEqual<unknown>(rescored.files["a.ts"]?.traits, {
        "traits/example.md": Check.TraitResult.cases.Assessed.make({ assessment: stored })
      })
      assert.deepEqual(rescored.context.model, assessed.context.model)
    })
  )

  it.effect("leaves what a newer file, trait or model saved during confirmation", () =>
    Effect.gen(function* () {
      const source = WorkspacePath.make("file.ts")
      const name = Trait.TraitName.make("example")
      const assessment = { segments: [{ scores: TestScores.make(1, 0.1) }] } as const
      const before = yield* pipe(
        {
          context: {
            model: "openrouter/example",
            threshold: Threshold.standard,
            traits: [
              {
                pin: { path: "traits/example.md", digest },
                content: { name, purpose: "Example", assertion: "Check this." }
              }
            ]
          },
          files: {
            [source]: {
              read: { _tag: "Read", digest },
              traits: { "traits/example.md": { _tag: "Assessed", assessment } }
            }
          }
        },
        S.decodeEffect(Check.CheckResult)
      )
      const changed = Digest.Digest.make(String.repeat("b", 64))
      const state = yield* Layer.build(TestDatabase.layerTemporary)
      for (const [fileDigest, criteriaDigest, model] of [
        [changed, digest, "openrouter/example"],
        [digest, changed, "openrouter/example"],
        [digest, digest, "openai/other"]
      ] as const) {
        const current = [{ path: source, model, fileDigest, criteriaDigest, assessment }]
        const after = yield* Effect.gen(function* () {
          yield* TestDatabase.seed(current)
          const report = yield* Report.make(before).pipe(Effect.provide(Report.FindingIdGenerator.layer))
          assert.isDefined(report)
          const accepted = yield* Dismissal.accept({
            model: before.context.model,
            proposals: Array.map(
              Array.fromIterable(Report.indexFindings({ report, checkResult: before })),
              ([findingId, item]) => ({
                dismissal: Report.pinDismissal(item, Reason.make("Old evidence")),
                findingId
              })
            ),
            current: before
          })
          assert.isEmpty(accepted)
          return yield* TestDatabase.assessments
        }).pipe(Effect.provide(state))
        assert.deepEqual<unknown>(after, current)
      }
    })
  )

  it.effect("accepts only the dismissed segment without spending and invalidates it on file or trait changes", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "ab" }, S.decodeEffect(Input))
      const segments = yield* pipe(
        [
          { input, offsets: { start: 0, end: 1 } },
          { input, offsets: { start: 1, end: 2 } }
        ],
        S.decodeEffect(S.Array(Segment))
      )
      const trait = yield* pipe(
        {
          name: "example",
          purpose: "Example",
          assertion: "Check this."
        },
        S.decodeEffect(Trait.Trait)
      )
      const resolved = yield* TestTrait.resolve(trait)
      const config = yield* pipe(
        { models: { decision: "openrouter/example" }, include: [input.path] },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      const state = yield* Layer.build(TempAllowance.layer())
      const saved = TestDatabase.assessments.pipe(Effect.provide(state))
      const questions: Array<number> = []
      const provide =
        ({
          amount,
          source = input,
          version = resolved
        }: {
          readonly amount?: Money.UsdLimit
          readonly source?: typeof input
          readonly version?: typeof resolved
        } = {}) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          TestTrait.write({ root, traits: [version.content], inputs: [source] }).pipe(
            Effect.andThen(TempAllowance.reset(amount)),
            Effect.andThen(effect),
            Effect.provide([
              Layer.succeed(Agent, TestAgent.unexpected),
              Layer.succeed(TraitsConfig.CurrentTraitsConfig, config),
              Layer.succeed(TraitsLock.CurrentTraitsLock, noRulings),
              Layer.succeed(Segmenter, { segment: () => Stream.fromIterable(segments) }),
              Layer.succeed(GitRoot, { root, main: undefined }),
              Layer.succeedContext(state),
              Layer.effect(
                DecisionModel.DecisionModel,
                DecisionModel.make({
                  decide: ({ decisions }) => {
                    questions.push(Record.size(decisions))
                    return Effect.succeed({
                      answers: Record.map(decisions, () => ({
                        _tag: "Classify" as const,
                        label: "violating",
                        probabilities: { conforming: 0, violating: 1, "not-applicable": 0 }
                      })),
                      metadata: { cost: 1 },
                      usage: { inputTokens: 1, outputTokens: 0 }
                    })
                  }
                })
              )
            ])
          )
      const before = yield* Check.check.pipe(provide({ amount: Money.Usd.make(1) }))
      const assessment = saved.pipe(
        Effect.flatMap(([row]) => pipe(row?.assessment, S.decodeUnknownEffect(Assessment.Assessment)))
      )
      const [file] = yield* saved
      assert.isDefined(file)
      const original = yield* assessment
      const finding = original.segments[1]!
      const { location } = finding
      assert.isDefined(location)
      const reason = Reason.make("Encoded value")
      const candidates = Effect.fnUntraced(function* (snapshot: Check.CheckResult) {
        const report = yield* Report.make(snapshot).pipe(Effect.provide(Report.FindingIdGenerator.layer))
        assert.isDefined(report)
        return Array.flatMap(
          Array.fromIterable(Report.indexFindings({ report, checkResult: snapshot })),
          ([findingId, item]) =>
            PositionRange.equals(item.value.location, location)
              ? [{ dismissal: Report.pinDismissal(item, reason), findingId }]
              : []
        )
      })
      const review = Effect.fnUntraced(function* (snapshot: Check.CheckResult, current: Check.CheckResult) {
        const pending = yield* candidates(snapshot)
        const accepted = yield* Dismissal.accept({ model: snapshot.context.model, proposals: pending, current })
        return {
          checkResult: Check.withDismissals(
            current,
            Array.map(accepted, (item) => item.dismissal)
          ),
          accepted,
          pending
        }
      })
      const verify = Check.check.pipe(Effect.flatMap((current) => review(before, current)))
      const newer = {
        ...file,
        assessment: {
          segments: Array.map(file.assessment.segments, (item) => ({
            ...item,
            scores: TestScores.make(1, 1)
          }))
        }
      }
      yield* TestDatabase.seed([newer]).pipe(Effect.provide(state))
      const superseding = yield* verify.pipe(provide())
      assert.isEmpty(superseding.accepted)
      const preserved = yield* saved
      assert.deepEqual(preserved, [newer])
      yield* TestDatabase.seed([file]).pipe(Effect.provide(state))
      const stale = yield* review(before, {
        ...before,
        context: {
          ...before.context,
          traits: [{ ...resolved, pin: { ...resolved.pin, path: "other.traits/moved.md" } }]
        }
      }).pipe(provide())
      assert.isEmpty(stale.accepted)
      const unchanged = yield* saved
      assert.deepEqual(unchanged, [file])
      const verified = yield* verify.pipe(provide())
      const fileDigest = yield* pipe(file.fileDigest, S.decodeEffect(Digest.Digest))
      assert.deepEqual(verified.accepted, [
        {
          findingId: verified.pending[0]!.findingId,
          dismissal: {
            file: { path: input.path, digest: fileDigest },
            trait: resolved.pin,
            value: { location, reason }
          }
        }
      ])
      const cached = yield* Check.check.pipe(provide())
      assert.deepEqual(verified.checkResult, cached)
      assert.deepEqual(questions, [2])
      const updated = yield* assessment
      assert.deepEqual<unknown>(updated.segments[1], { ...finding, dismissed: "Encoded value" })
      const outcome = cached.files[input.path]?.traits[resolved.pin.path]
      assert.strictEqual(outcome?._tag, "Assessed")
      assert.lengthOf(Array.filter(updated.segments, Assessment.isSuspicious(cached.context.threshold)), 1)
      const segment = yield* pipe(finding, S.encodeEffect(Assessment.SegmentAssessment))
      const partial = yield* pipe(
        {
          context: {
            model: "openrouter/example",
            threshold: Threshold.standard,
            traits: [resolved]
          },
          files: {
            [input.path]: {
              read: { _tag: "Read", digest: file.fileDigest },
              traits: {
                [resolved.pin.path]: {
                  _tag: "Incomplete",
                  reason: { _tag: "AllowanceExhausted" },
                  partial: { segments: [segment] }
                }
              }
            }
          }
        },
        S.decodeEffect(Check.CheckResult)
      )
      const repeated = yield* review(cached, cached).pipe(provide())
      assert.isEmpty(repeated.accepted)
      const superseded = yield* review(partial, cached).pipe(provide())
      assert.isEmpty(superseded.accepted)
      assert.deepEqual(superseded.checkResult.files, cached.files)
      yield* TestDatabase.seed([]).pipe(Effect.provide(state))
      const dynamic = yield* TestTrait.resolve({ ...trait, prelude: "Find callers." })
      for (const snapshot of [partial, before, { ...before, context: { ...before.context, traits: [dynamic] } }]) {
        const confirmed = yield* review(snapshot, snapshot).pipe(provide())
        assert.isEmpty(confirmed.accepted)
        assert.deepEqual(confirmed.checkResult, snapshot)
      }
      const afterConfirmation = yield* saved
      assert.isEmpty(afterConfirmation)
      assert.deepEqual(questions, [2])
      yield* TestDatabase.seed([{ ...file, complete: false, assessment: { segments: [segment] } }]).pipe(
        Effect.provide(state)
      )
      const resumed = yield* Check.check.pipe(provide({ amount: Money.Usd.make(1) }))
      assert.deepEqual(questions, [2, 1])
      assert.deepEqual(resumed.files, before.files)
      const changed = yield* verify.pipe(provide({ source: { ...input, content: "ac" } }))
      assert.isEmpty(changed.accepted)
      assert.strictEqual(changed.checkResult.files[input.path]?.traits[resolved.pin.path]?._tag, "Incomplete")
      const revised = yield* TestTrait.resolve({ ...trait, assertion: "Revised" })
      const refreshed = yield* verify.pipe(provide({ version: revised }))
      assert.isEmpty(refreshed.accepted)
      assert.strictEqual(refreshed.checkResult.files[input.path]?.traits[resolved.pin.path]?._tag, "Incomplete")
    })
  )

  it.effect("refreshes input and trait paths between checks under the same services", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const trait = (name: string) => `---\nname: ${name}\npurpose: Example\nassertion: Check this.\n---\n`
      const root = yield* TempRepo.make({ "a.ts": "example", "traits/first.md": trait("first") })
      yield* Effect.gen(function* () {
        const before = yield* Check.check
        assert.deepEqual(Record.keys(before.files), ["a.ts"])
        yield* fs.rename(`${root}/a.ts`, `${root}/b.ts`)
        yield* TempRepo.write({ root, file: "traits/second.md", content: trait("second") })
        const after = yield* Check.check
        assert.deepEqual(Record.keys(after.files), ["b.ts"])
        assert.deepEqual(Record.keys(after.files["b.ts"]!.traits), ["traits/first.md", "traits/second.md"])
      }).pipe(
        Effect.provide(TempRepo.layer(root, { include: ["*.ts"] })),
        Effect.provideService(Agent, TestAgent.unexpected),
        Effect.provide(TestDatabase.layerTemporary),
        Effect.provide([
          TempAllowance.layer(),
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
      const open = yield* pipe(
        {
          name: "open",
          purpose: "Example",
          assertion: "Check this."
        },
        S.decodeEffect(Trait.Trait),
        Effect.flatMap(TestTrait.resolve)
      )
      const inputs = yield* pipe(
        [
          { path: "a.ts", content: "target" },
          { path: "docs/.hidden.md", content: "other" }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        {
          models: { decision: "openrouter/example" },
          include: Array.map(inputs, (input) => input.path)
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [open.content], inputs })
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const { files } = yield* Check.check.pipe(
        Effect.provideService(Agent, TestAgent.unexpected),
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
        Effect.provide([
          TempAllowance.layer(Money.Usd.make(10)),
          DefaultSegmenter.layer,
          Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => unavailable }))
        ]),
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(TestDatabase.layerTemporary)
      )
      const unassessed = {
        "traits/open.md": Check.TraitResult.cases.Incomplete.make({
          reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.UnknownError.make({})
        })
      }
      assert.deepEqual<unknown>(files["a.ts"]?.traits, unassessed)
      assert.deepEqual<unknown>(files["docs/.hidden.md"]?.traits, unassessed)
    })
  )

  it.effect("leaves an oversized file unread unless the oversized setting covers it", () =>
    Effect.gen(function* () {
      const open = yield* pipe(
        {
          name: "open",
          purpose: "Example",
          assertion: "Check this."
        },
        S.decodeEffect(Trait.Trait),
        Effect.flatMap(TestTrait.resolve)
      )
      const inputs = yield* pipe(
        [
          { path: "small.ts", content: "tiny" },
          { path: "large.lock", content: String.repeat("x", 65) },
          { path: "allowed/large.md", content: String.repeat("x", 65) }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        {
          models: { decision: "openrouter/example" },
          include: Array.map(inputs, (input) => input.path),
          oversized: ["allowed/"]
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [open.content], inputs })
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const result = yield* Check.check.pipe(
        Effect.provideService(Check.CheckSelection, {
          files: [GlobPatterns.GlobPattern.make("large.lock"), GlobPatterns.GlobPattern.make("allowed/large.md")]
        }),
        Effect.provideService(InputPolicy, { maxBytes: 64 }),
        Effect.provideService(Agent, TestAgent.unexpected),
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
        Effect.provide([
          TempAllowance.layer(Money.Usd.make(10)),
          DefaultSegmenter.layer,
          Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => unavailable }))
        ]),
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(TestDatabase.layerTemporary)
      )
      assert.deepEqual<unknown>(result.files["large.lock"], {
        read: Check.FileRead.cases.Oversized.make({ bytes: 65, limit: 64 }),
        traits: { "traits/open.md": Check.TraitResult.cases.Excluded.make({ by: "size" }) }
      })
      assert.strictEqual(result.files["allowed/large.md"]?.read._tag, "Read")
      assert.strictEqual(
        Check.oversizedNotice(result),
        "Not checked for size: large.lock (1 KiB, over 1 KiB). In traits.json, add each to oversized to check it whatever its size, or to exclude to leave it out."
      )
      const report = yield* Report.make(result).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.deepEqual<unknown>(
        Array.map(report?.incomplete ?? [], (entry) => entry.path),
        ["allowed/large.md"]
      )
    })
  )

  it.effect("narrows one check to the selected files and traits within what the project selects", () =>
    Effect.gen(function* () {
      const traits = yield* pipe(
        [
          { name: "first", purpose: "Example", assertion: "Check this." },
          { name: "second", purpose: "Example", assertion: "Check that." }
        ],
        S.decodeEffect(S.Array(Trait.Trait))
      )
      const inputs = yield* pipe(
        [
          { path: "src/a.ts", content: "target" },
          { path: "src/[id]/b.ts", content: "target" },
          { path: "docs/c.md", content: "target" },
          { path: "skipped/d.ts", content: "target" }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        { models: { decision: "openrouter/example" }, include: ["src", "docs"] },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits, inputs })
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const patterns = S.decodeEffect(S.UndefinedOr(S.Array(GlobPatterns.GlobPattern)))
      const run = (selection: { readonly files?: ReadonlyArray<string>; readonly traits?: ReadonlyArray<string> }) =>
        Check.check.pipe(
          Effect.provideServiceEffect(
            Check.CheckSelection,
            Effect.all(
              { files: patterns(selection.files), traits: patterns(selection.traits) },
              { concurrency: "unbounded" }
            )
          ),
          Effect.provideService(Agent, TestAgent.unexpected),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
          Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
          Effect.provide([
            TempAllowance.layer(Money.Usd.make(10)),
            DefaultSegmenter.layer,
            Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => unavailable }))
          ]),
          Effect.provideService(GitRoot, { root, main: undefined }),
          Effect.provide(TestDatabase.layerTemporary)
        )
      const outcomes = (result: Check.CheckResult) => Record.map(result.files, (file) => Record.keys(file.traits))
      const all = yield* run({})
      assert.deepStrictEqual(outcomes(all), {
        "docs/c.md": ["traits/first.md", "traits/second.md"],
        "src/[id]/b.ts": ["traits/first.md", "traits/second.md"],
        "src/a.ts": ["traits/first.md", "traits/second.md"]
      })
      const narrowed = yield* run({
        files: ["src/[id]/b.ts", "docs", "skipped/**"],
        traits: ["traits/sec*.md"]
      })
      assert.deepStrictEqual(outcomes(narrowed), {
        "docs/c.md": ["traits/second.md"],
        "src/[id]/b.ts": ["traits/second.md"]
      })
      assert.lengthOf(narrowed.context.traits, 2)
      const none = yield* run({ files: ["absent"] })
      assert.deepStrictEqual(outcomes(none), {})
      const error = yield* Effect.flip(run({ traits: ["traits", "traits/third.md"] }))
      assert.instanceOf(error, Check.UnmatchedTraitSelectionError)
      assert.deepStrictEqual<ReadonlyArray<string>>(error.patterns, ["traits/third.md"])
    })
  )

  it.effect("skips the traits that contradict one another and checks them all when comparison fails", () =>
    Effect.gen(function* () {
      const traits = yield* Effect.forEach(
        [
          { name: "spread", purpose: "Example", assertion: "Spread shared fields." },
          { name: "nest", purpose: "Example", assertion: "Nest shared fields." }
        ],
        (fields) => pipe(fields, S.decodeEffect(Trait.Trait), Effect.flatMap(TestTrait.resolve)),
        { concurrency: "unbounded" }
      )
      const inputs = yield* pipe([{ path: "a.ts", content: "target" }], S.decodeEffect(S.Array(Input)))
      const config = yield* pipe(
        { models: { decision: "openrouter/example" }, include: ["a.ts"] },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: Array.map(traits, (trait) => trait.content), inputs })
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const run = (relate: boolean) => {
        const comparison = relate
          ? Effect.succeed({
              answers: {
                c0: {
                  _tag: "Classify" as const,
                  label: "contradiction",
                  probabilities: { duplicate: 0, contradiction: 0.9, overlap: 0, distinct: 0.1 }
                }
              },
              metadata: { cost: 0 },
              usage: { inputTokens: 1, outputTokens: 0 }
            })
          : unavailable
        return Check.check.pipe(
          Effect.provideService(Agent, TestAgent.unexpected),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
          Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
          Effect.provide([
            TempAllowance.layer(Money.Usd.make(10)),
            DefaultSegmenter.layer,
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: ({ decisions }) =>
                  decisions.c0 === undefined
                    ? Effect.succeed({
                        answers: Record.map(decisions, () => ({
                          _tag: "Classify" as const,
                          label: "conforming",
                          probabilities: { conforming: 1, violating: 0, "not-applicable": 0 }
                        })),
                        metadata: { cost: 0 },
                        usage: { inputTokens: 1, outputTokens: 0 }
                      })
                    : comparison
              })
            )
          ]),
          Effect.provideService(GitRoot, { root, main: undefined }),
          Effect.provide(TestDatabase.layerTemporary)
        )
      }
      const failed = yield* run(false)
      assert.notProperty(failed, "contradictions")
      assert.deepEqual(failed.incompleteComparisons, { unanswered: 1 })
      const report = yield* Report.make(failed).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isTrue(Report.hasIncomplete(report))
      assert.isFalse(Report.hasUnfundedChecks(report))
      assert.strictEqual(failed.files["a.ts"]?.traits["traits/spread.md"]?._tag, "Assessed")
      const { contradictions, files } = yield* run(true)
      assert.lengthOf(contradictions ?? [], 1)
      assert.deepEqual(
        new Set([contradictions?.[0]?.first, contradictions?.[0]?.second]),
        new Set(["traits/spread.md", "traits/nest.md"])
      )
      assert.strictEqual(contradictions?.[0]?.relation, "contradiction")
      assert.deepEqual<unknown>(files["a.ts"]?.traits, {
        "traits/spread.md": Check.TraitResult.cases.Contradicting.make({}),
        "traits/nest.md": Check.TraitResult.cases.Contradicting.make({})
      })
    })
  )

  it.effect("baselines file assessments while reporting unanswered trait comparisons", () =>
    Effect.gen(function* () {
      const decode = S.decodeEffect(Trait.Trait)
      const open = yield* decode({ name: "open", purpose: "Example", assertion: "Check this." })
      const dynamic = yield* decode({
        name: "dynamic",
        purpose: "Example",
        assertion: "Check that.",
        path: "b.ts",
        prelude: "Find callers."
      })
      const filtered = yield* decode({
        name: "filtered",
        purpose: "Example",
        assertion: "Check those.",
        content: "target"
      })
      const inputs = yield* pipe(
        [
          { path: "a.ts", content: "target" },
          { path: "b.ts", content: "other" }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        {
          models: { decision: "openrouter/example" },
          include: Array.map(inputs, (input) => input.path)
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [open, dynamic, filtered], inputs })
      const unavailable = AiError.make({ module: "Test", method: "decide", reason: AiError.UnknownError.make({}) })
      const state = yield* Layer.build(TempAllowance.layer(Money.Usd.make(10)))
      const provide = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
          Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
          Effect.provideService(GitRoot, { root, main: undefined }),
          Effect.provide(state)
        )
      const check = Check.check.pipe(
        Effect.provideService(Agent, TestAgent.unexpected),
        Effect.provide([
          DefaultSegmenter.layer,
          Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => unavailable }))
        ]),
        provide
      )
      const added = yield* provide(Check.baseline)
      assert.strictEqual(added, 4)
      const again = yield* provide(Check.baseline)
      assert.strictEqual(again, 0)
      const byBaseline = Check.TraitResult.cases.Excluded.make({ by: "baseline" })
      const passed = yield* check
      assert.deepEqual<unknown>(passed.files["a.ts"]?.traits, {
        "traits/open.md": byBaseline,
        "traits/dynamic.md": Check.TraitResult.cases.Excluded.make({ by: "path" }),
        "traits/filtered.md": byBaseline
      })
      assert.deepEqual<unknown>(passed.files["b.ts"]?.traits, {
        "traits/open.md": byBaseline,
        "traits/dynamic.md": byBaseline,
        "traits/filtered.md": Check.TraitResult.cases.Excluded.make({ by: "content" })
      })
      const report = yield* Report.make(passed).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      // A baseline covers file assessments, not unanswered comparisons between traits.
      assert.deepEqual<unknown>(report, {
        findings: [],
        incomplete: [],
        guidance: {},
        incompleteComparisons: { unanswered: 3 }
      })
      yield* TempRepo.write({ root, file: "a.ts", content: "target changed" })
      const edited = yield* check
      assert.strictEqual(edited.files["a.ts"]?.traits["traits/open.md"]?._tag, "Incomplete")
      assert.deepEqual<unknown>(edited.files["b.ts"]?.traits["traits/open.md"], byBaseline)
    })
  )

  it.effect("baselines an oversized file only when the oversized setting covers it", () =>
    Effect.gen(function* () {
      const open = yield* S.decodeEffect(Trait.Trait)({ name: "open", purpose: "Example", assertion: "Check this." })
      const inputs = yield* pipe(
        [
          { path: "small.ts", content: "tiny" },
          { path: "large.lock", content: String.repeat("x", 65) },
          { path: "allowed/large.md", content: String.repeat("x", 65) }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        {
          models: { decision: "openrouter/example" },
          include: Array.map(inputs, (input) => input.path),
          oversized: ["allowed/"]
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [open], inputs })
      const added = yield* Check.baseline.pipe(
        Effect.provideService(InputPolicy, { maxBytes: 64 }),
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(TestDatabase.layerTemporary)
      )
      assert.strictEqual(added, 2)
    })
  )

  it.effect("keeps what finished before a run was interrupted", () =>
    Effect.gen(function* () {
      const open = yield* pipe(
        {
          name: "open",
          purpose: "Example",
          assertion: "Check this."
        },
        S.decodeEffect(Trait.Trait),
        Effect.flatMap(TestTrait.resolve)
      )
      const inputs = yield* pipe(
        [
          { path: "a.ts", content: "first" },
          { path: "b.ts", content: "second" }
        ],
        S.decodeEffect(S.Array(Input))
      )
      const config = yield* pipe(
        {
          models: { decision: "openrouter/example" },
          include: Array.map(inputs, (input) => input.path),
          concurrency: 1
        },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [open.content], inputs })
      const state = yield* Layer.build(TempAllowance.layer())
      let requests = 0
      const exit = yield* TempAllowance.reset(Money.Usd.make(10)).pipe(
        Effect.andThen(Check.check),
        Effect.provideService(Agent, TestAgent.unexpected),
        Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
        Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
        Effect.provide([
          DefaultSegmenter.layer,
          Layer.effect(
            DecisionModel.DecisionModel,
            DecisionModel.make({
              decide: (request) =>
                ++requests > 1
                  ? Effect.interrupt
                  : Effect.succeed({
                      answers: Record.map(request.decisions, () => ({
                        _tag: "Classify" as const,
                        label: "conforming",
                        probabilities: { conforming: 1, violating: 0, "not-applicable": 0 }
                      })),
                      metadata: { cost: 1 },
                      usage: { inputTokens: 1, outputTokens: 0 }
                    })
            })
          )
        ]),
        Effect.provideService(GitRoot, { root, main: undefined }),
        Effect.provide(state),
        Effect.exit
      )
      assert.isTrue(Exit.hasInterrupts(exit))
      const saved = yield* TestDatabase.assessments.pipe(Effect.provide(state))
      assert.deepEqual(
        Array.map(saved, (row) => [row.path, row.criteriaDigest]),
        [["a.ts", open.pin.digest]]
      )
    })
  )

  it.effect("saves each request as it returns and asks again only for what an interrupted pack left unsaved", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "abc" }, S.decodeEffect(Input))
      const segments = yield* pipe(
        [
          { input, offsets: { start: 0, end: 1 } },
          { input, offsets: { start: 1, end: 2 } },
          { input, offsets: { start: 2, end: 3 } }
        ],
        S.decodeEffect(S.Array(Segment))
      )
      const resolved = yield* pipe(
        {
          name: "example",
          purpose: "Example",
          assertion: "Check this."
        },
        S.decodeEffect(Trait.Trait),
        Effect.flatMap(TestTrait.resolve)
      )
      const config = yield* pipe(
        { models: { decision: "openrouter/example" }, include: [input.path] },
        S.decodeEffect(TraitsConfig.TraitsConfig)
      )
      const root = yield* TempRepo.make({})
      yield* TestTrait.write({ root, traits: [resolved.content], inputs: [input] })
      const policy = yield* DecisionPolicy
      const state = yield* Layer.build(TempAllowance.layer())
      const saved = TestDatabase.assessments.pipe(Effect.provide(state))
      let requests = 0
      const awaitSaved = Effect.fnUntraced(function* (count: number) {
        while (true) {
          const rows = yield* saved
          if (Array.reduce(rows, 0, (total, row) => total + row.assessment.segments.length) >= count) {
            return
          }
          yield* Effect.yieldNow
        }
      }, Effect.orDie)
      const runCheck = (answered: number) =>
        TempAllowance.reset(Money.Usd.make(10)).pipe(
          Effect.andThen(Check.check),
          Effect.provideService(Agent, TestAgent.unexpected),
          Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
          Effect.provideService(TraitsLock.CurrentTraitsLock, noRulings),
          Effect.provideService(DecisionPolicy, { ...policy, maxQuestions: 1 }),
          Effect.provideService(Segmenter, { segment: () => Stream.fromIterable(segments) }),
          Effect.provide([
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: (request) =>
                  ++requests > answered
                    ? awaitSaved(answered).pipe(Effect.andThen(Effect.interrupt))
                    : Effect.succeed({
                        answers: Record.map(request.decisions, () => ({
                          _tag: "Classify" as const,
                          label: "conforming",
                          probabilities: { conforming: 1, violating: 0, "not-applicable": 0 }
                        })),
                        metadata: { cost: 1 },
                        usage: { inputTokens: 1, outputTokens: 0 }
                      })
              })
            )
          ]),
          Effect.provideService(GitRoot, { root, main: undefined }),
          Effect.provide(state),
          Effect.exit
        )
      const interrupted = yield* runCheck(2)
      assert.isTrue(Exit.hasInterrupts(interrupted))
      const partial = yield* saved
      assert.deepEqual(
        Array.map(partial, (row) => [row.complete, row.assessment.segments.length]),
        [[false, 2]]
      )

      requests = 0
      const resumed = yield* runCheck(1)
      assert.strictEqual(requests, 1)
      assert.isTrue(Exit.isSuccess(resumed))
      const finished = yield* saved
      assert.deepEqual(
        Array.map(finished, (row) => [row.complete, row.assessment.segments.length]),
        [[undefined, 3]]
      )

      requests = 0
      const reused = yield* runCheck(0)
      assert.strictEqual(requests, 0)
      assert.strictEqual(
        Exit.isSuccess(reused) ? reused.value.files[input.path]?.traits[resolved.pin.path]?._tag : undefined,
        "Assessed"
      )
    })
  )
})

describe("segment results", () => {
  it.effect("normalizes rounded distributions consistently for live and cached scores", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "target" }, S.decodeEffect(Input))
      for (const [conforming, violating, absent, applicability, conformance] of [
        [0, 0, 1 - Number.EPSILON, 0, undefined],
        [1e-18, 0, 1, 1e-18, 1],
        [0.2, 0.3, 0.4999999, 0.5 / 0.9999999, 0.4]
      ] as const) {
        const result = yield* Check.SegmentResult.fromOutcome(
          { input },
          Result.succeed({
            _tag: "Classify",
            label: "not-applicable",
            probabilities: { conforming, violating, "not-applicable": absent }
          })
        )
        if (Result.isFailure(result)) {
          return assert.fail("Expected valid rounded probabilities")
        }
        const { scores } = result.success
        assert.strictEqual(scores.applicability, applicability)
        assert.strictEqual<number | undefined>(scores.conformance, conformance)
        const cached = SegmentRow.toAssessment({ id: 1, assessment: 1, ...SegmentRow.fromAssessment(result.success) })
        assert.deepEqual(cached, result.success)
      }
    })
  )

  it.effect("reads the model's answers and folds them into one outcome per trait", () =>
    Effect.gen(function* () {
      const input = yield* pipe({ path: "a.ts", content: "target" }, S.decodeEffect(Input))
      const read = ({
        conforming,
        violating,
        inapplicable
      }: {
        readonly conforming: number
        readonly violating: number
        readonly inapplicable: number
      }) =>
        Check.SegmentResult.fromOutcome(
          { input },
          Result.succeed({
            _tag: "Classify",
            label: "violating",
            probabilities: { conforming, violating, "not-applicable": inapplicable }
          })
        )
      const suspected = yield* read({ conforming: 0.1, violating: 0.9, inapplicable: 0 })
      const boundary = yield* read({ conforming: 0.06, violating: 0.54, inapplicable: 0.4 })
      if (Result.isFailure(boundary)) {
        return assert.fail("Expected valid probabilities")
      }
      const cutoff = yield* pipe([0.1, 0.5], S.decodeEffect(Threshold.Threshold))
      assert.deepEqual(
        Assessment.verdict(cutoff, boundary.success),
        Assessment.Verdict.cases.Uncertain.make({ reason: "conformance" })
      )
      const lower = yield* read({ conforming: 0.05, violating: 0.4, inapplicable: 0.55 })
      assert.isTrue(Result.isSuccess(lower))
      if (Result.isSuccess(lower)) {
        assert.deepEqual(
          Assessment.verdict(Threshold.standard, lower.success),
          Assessment.Verdict.cases.Uncertain.make({ reason: "applicability" })
        )
      }
      const below = yield* read({ conforming: 0.025, violating: 0.225, inapplicable: 0.75 })
      assert.deepEqual<unknown>(
        below,
        Result.succeed({
          scores: {
            applicability: 0.25,
            conformance: 0.1,
            probabilities: { conforming: 0.025, violating: 0.225, "not-applicable": 0.75 }
          }
        })
      )
      const uncertain = yield* read({ conforming: 0.05, violating: 0.45, inapplicable: 0.5 })
      assert.deepEqual<unknown>(
        uncertain,
        Result.succeed({
          scores: {
            applicability: 0.5,
            conformance: 0.1,
            probabilities: { conforming: 0.05, violating: 0.45, "not-applicable": 0.5 }
          }
        })
      )
      const inapplicable = yield* read({ conforming: 0, violating: 0, inapplicable: 1 })
      const malformed = yield* Effect.flip(read({ conforming: Number.NaN, violating: 0.5, inapplicable: 0 }))
      assert.instanceOf(malformed, S.SchemaError)
      const unreadable = yield* Check.SegmentResult.fromOutcome(
        { input },
        Result.fail({ _tag: "Unanswered", reason: "Missing", description: "Missing decision." })
      )
      const suspicion = {
        scores: {
          applicability: 1,
          conformance: 0.1,
          probabilities: { conforming: 0.1, violating: 0.9, "not-applicable": 0 }
        }
      }
      const absent = {
        scores: { applicability: 0, probabilities: { conforming: 0, violating: 0, "not-applicable": 1 } }
      }
      assert.deepEqual<unknown>(suspected, Result.succeed(suspicion))
      assert.deepEqual<unknown>(inapplicable, Result.succeed(absent))
      assert.deepEqual<unknown>(unreadable, Check.SegmentResult.invalid)
      const assessment = yield* pipe({ segments: [suspicion, absent] }, S.decodeEffect(Assessment.Assessment))
      const partial = yield* pipe({ segments: [suspicion] }, S.decodeEffect(Assessment.Assessment))
      assert.deepEqual<unknown>(
        Check.fromSegmentResults([suspected, inapplicable]),
        Check.TraitResult.cases.Assessed.make({ assessment })
      )
      assert.deepEqual<unknown>(
        Check.fromSegmentResults([suspected, Check.SegmentResult.allowanceExhausted, unreadable]),
        Check.TraitResult.cases.Incomplete.make({
          reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({}),
          partial
        })
      )
      assert.deepEqual<unknown>(
        Check.fromSegmentResults([]),
        Check.TraitResult.cases.Incomplete.make({
          reason: Assessment.IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({})
        })
      )
    })
  )
})
