import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Record, Schema as S, Stream } from "effect"
import { DecisionModel } from "effect/ai"
import { Digest } from "effect/crypto"

import { Agent } from "../Agent/index.ts"
import { AssessmentStore } from "../AssessmentStore.ts"
import { checkWithRetrieval, type EvidencePolicy } from "../Check/index.ts"
import { InputResolver } from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import { Money, Reason } from "../schema/index.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestTrait from "./TestTrait.ts"

const limits = { maxRequests: 2, maxMatches: 5, maxTokens: 500 }
const path = "src/value.ts"
const entry = { strategy: "exports", scope: { path: "src/index.ts" }, parameters: {} }
const run = Effect.fnUntraced(function* (
  script: ReadonlyArray<Readonly<Record<string, string>>>,
  policy: EvidencePolicy = { limits },
  directory?: string,
  entryText?: string,
  workspace?: ReadonlyMap<string, string>
) {
  const config = yield* S.decodeEffect(TraitsConfig.TraitsConfig)({ models: { decision: "openai/example" } })
  const traits = yield* Effect.forEach(
    Record.keys(script[0] ?? { s0_t0: "" }),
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
          const uncertain = labels[key] === "uncertain"
          const label = uncertain ? "compliant" : labels[key]
          assert.isDefined(label)
          assert.property(decision.criteria, label)
          return {
            _tag: "Classify" as const,
            label,
            probabilities: uncertain
              ? { compliant: 0.51, violation: 0.49, "not-applicable": 0 }
              : Record.map(decision.criteria, (_, name) => (name === label ? 1 : 0))
          }
        }),
        metadata: { openrouter: { cost: 1 } },
        usage: { inputTokens: 10, outputTokens: 1 }
      })
    }
  })
  const reads: Array<string> = []
  const report = yield* checkWithRetrieval(policy).pipe(
    Effect.provide(
      directory === undefined
        ? Layer.fresh(TempAllowance.database.pipe(Layer.provide(NodeServices.layer)))
        : TestDatabase.layerAt(directory)
    ),
    Effect.provideService(DecisionModel.DecisionModel, model),
    Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
    Effect.provideService(Trait.TraitResolver, { traits: Effect.succeed(traits) }),
    Effect.provideService(Agent, TestAgent.unexpected),
    Effect.provideService(InputResolver, {
      paths: Effect.succeed(workspace === undefined ? [path, "src/index.ts"] : Array.fromIterable(workspace.keys())),
      read: (file) => {
        reads.push(file)
        return Effect.succeed({
          path: file,
          content:
            workspace?.get(file) ??
            (file === path ? "export const value = 1" : (entryText ?? 'export { value as renamed } from "./value"'))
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
  return { report, calls, reads, results: Array.map(traits, (trait) => report.files[path]?.traits[trait.pin.path]) }
})

layer(Layer.mergeAll(TempAllowance.layer(Money.Unlimited), Digest.layerWebCrypto, NodeServices.layer))(
  "evidence routing",
  (it) => {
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

    it.effect("replays before spending and scopes dismissals to the refreshed evidence", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const first = yield* run(
          [{ s0_t0: "compliant" }, { s0_t0: "workspace" }, { s0_t0: "entry" }, { s0_t0: "violation" }],
          { limits },
          directory
        )
        const report = yield* Report.make(first.report).pipe(Effect.provide(Report.FindingIdGenerator.layer))
        const [finding] = Report.indexFindings({ report, checkResult: first.report }).values()
        assert.isDefined(finding)
        assert.isDefined(finding.assessmentKey)
        const dismissal = Report.pinDismissal(finding, Reason.make("Accepted for this export."))
        const dismiss = AssessmentStore.use((store) =>
          store.dismiss({
            model: first.report.model,
            threshold: first.report.threshold,
            candidates: [{ dismissal }]
          })
        ).pipe(Effect.provide(TestDatabase.storeAt(directory)))
        const saved = yield* dismiss
        assert.lengthOf(saved, 1)
        const same = yield* run([], { limits }, directory, '// unrelated\nexport { value as renamed } from "./value"')
        const unchanged = same.results[0]
        if (unchanged?._tag !== "Assessed") return assert.fail("Expected a replay hit")
        assert.strictEqual(unchanged.assessment.segments[0].dismissed, dismissal.value.reason)
        const modified = 'export { value as other } from "./value"'
        const changed = yield* run([{ s0_t0: "violation" }], { limits }, directory, modified)
        assert.property(changed.calls[0]?.decisions.s0_t0?.instructions, "enrichment")
        const current = changed.results[0]
        if (current?._tag !== "Assessed") return assert.fail("Expected reassessment")
        assert.notStrictEqual(current.assessment.segments[0].assessmentKey, finding.assessmentKey)
        assert.isUndefined(current.assessment.segments[0].dismissed)
        const repeated = yield* run([], { limits }, directory, modified)
        assert.deepEqual(repeated.results, changed.results)
        const stale = yield* dismiss
        assert.isEmpty(stale)
      })
    )

    it.effect("refreshes compiler evidence before deciding whether to reassess", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const workspace = new Map([
          [path, 'import { normalize } from "./index.ts"\nexport const result = normalize("abc")'],
          ["src/index.ts", 'export { parse as normalize } from "./parse.ts"'],
          ["src/parse.ts", 'import { convert } from "./convert.ts"\nexport const parse = (x: string) => convert(x)'],
          ["src/convert.ts", "export const convert = (x: string) => x.trim()"],
          ["tsconfig.json", '{"compilerOptions":{"allowImportingTsExtensions":true,"noEmit":true,"strict":true}}']
        ])
        const first = yield* run(
          [{ s0_t0: "compliant" }, { s0_t0: "workspace" }, { s0_t0: "type" }, { s0_t0: "compliant" }],
          { limits },
          directory,
          undefined,
          workspace
        )
        workspace.set("src/convert.ts", "export const convert = (x: string) => x.toUpperCase()")
        const same = yield* run([], { limits }, directory, undefined, workspace)
        assert.deepEqual(same.results, first.results)
        workspace.set("src/convert.ts", "export const convert = (x: string) => Number(x)")
        const changed = yield* run([{ s0_t0: "violation" }], { limits }, directory, undefined, workspace)
        const { enrichment } = yield* S.decodeUnknownEffect(S.Struct({ enrichment: S.String }))(
          changed.calls[0]?.decisions.s0_t0?.instructions
        )
        assert.include(enrichment, "number")
        assert.notDeepEqual(changed.results, same.results)
      })
    )

    it.effect("asks again after an inconclusive assessment and then reuses a conclusive one", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const uncertain = yield* run([{ s0_t0: "uncertain" }, { s0_t0: "local" }], { limits }, directory)
        const initial = uncertain.results[0]
        if (initial?._tag !== "Assessed") return assert.fail("Expected probabilities")
        assert.isUndefined(initial.assessment.segments[0].assessmentKey)
        const next = yield* run([{ s0_t0: "compliant" }, { s0_t0: "local" }], { limits }, directory)
        const cached = yield* run([], { limits }, directory)
        assert.deepEqual(cached.results, next.results)
      })
    )

    it.effect("invalidates a local answer when the host requires evidence and refuses a truncated replay", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* run([{ s0_t0: "compliant" }, { s0_t0: "local" }], { limits }, directory)
        const cached = yield* run([], { limits }, directory)
        assert.deepEqual(cached.reads, [path])
        const required = () => [entry]
        yield* run([{ s0_t0: "compliant" }, { s0_t0: "violation" }], { limits, required }, directory)
        const partial = yield* run([], { limits: { ...limits, maxTokens: 1 }, required }, directory)
        assert.deepInclude(partial.results[0], { reason: { _tag: "EvidenceUnavailable", reason: "Truncated" } })
        const recovered = yield* run([], { limits, required }, directory)
        assert.strictEqual(recovered.results[0]?._tag, "Assessed")
      })
    )
  }
)
