import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as AiError from "effect/ai/AiError"
import * as DecisionModel from "effect/ai/DecisionModel"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Match from "effect/Match"
import * as Number from "effect/Number"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"
import * as String from "effect/String"

import { Agent } from "../Agent/index.ts"
import * as Check from "../Check/index.ts"
import * as Comparison from "../Comparison/index.ts"
import * as Evolution from "../Evolution/index.ts"
import { GitFiles } from "../Git/index.ts"
import * as Report from "../Report/index.ts"
import { Snapshot } from "../Review/index.ts"
import { Reason, WorkspacePath } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Tension from "../Tension/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"

const trait = (fields: { readonly name: string; readonly subject: string; readonly assertion: string }) =>
  `---\nname: ${fields.name}\npurpose: Consistency.\nsubject: ${fields.subject}\nassertion: ${fields.assertion}\n---\n`

const files = {
  "traits/a.trait": trait({ name: "a", subject: "Error classes", assertion: "Always end the name in Error." }),
  "traits/b.trait": trait({ name: "b", subject: "Error classes", assertion: "Always give the name an Error suffix." }),
  "traits/c.trait": trait({ name: "c", subject: "Error classes", assertion: "Never end the name in Error." }),
  "traits/d.trait": trait({ name: "d", subject: "Pipelines", assertion: "Start with pipe." })
}

/** Relates two traits by the words of the second one's assertion, and counts the questions of each request it answers. */
const decisionModel = (requests: Array<number>, rejects: () => boolean) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    DecisionModel.make({
      decide: ({ decisions }) =>
        Effect.suspend(() => {
          if (rejects()) {
            return AiError.make({ module: "Test", method: "decide", reason: AiError.QuotaExhaustedError.make({}) })
          }
          requests.push(Record.size(decisions))
          return Effect.succeed({
            answers: Record.map(decisions, ({ instructions }) => {
              const label = Match.value(
                S.is(S.Struct({ other: S.Struct({ assertion: S.String }) }))(instructions)
                  ? instructions.other.assertion
                  : ""
              ).pipe(
                Match.when(String.includes("Never"), () => "contradiction" as const),
                Match.when(String.includes("Always"), () => "duplicate" as const),
                Match.orElse(() => "distinct" as const)
              )
              return {
                _tag: "Classify" as const,
                label,
                probabilities: { duplicate: 0, contradiction: 0, overlap: 0, distinct: 0, [label]: 1 }
              }
            }),
            metadata: { cost: 1 },
            usage: { inputTokens: 1, outputTokens: 1 }
          })
        })
    })
  )

const setup = Effect.gen(function* () {
  const root = yield* TempRepo.make(files)
  const asked: Array<number> = []
  const provider = { answers: Infinity }
  const services = yield* Layer.build(
    Layer.mergeAll(
      TraitsSession.layer,
      TempRepo.layer(root),
      decisionModel(asked, () => asked.length >= provider.answers),
      Layer.succeed(Agent, TestAgent.unexpected)
    ).pipe(Layer.provideMerge(TestDatabase.layerLockFromDirectory(root)))
  )
  const detect = Effect.gen(function* () {
    const traits = yield* Trait.traits
    return yield* Tension.detect({ traits })
  }).pipe(Effect.provide(GitFiles.layer, { local: true }), Effect.provide(services))
  return { root, services, asked, provider, detect }
})

const relations = Array.map((tension: Tension.Tension) => `${tension.first} ${tension.second} ${tension.relation}`)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Tension", (it) => {
  it.effect("resumes after the provider stops answering without repeating completed comparisons", () =>
    Effect.gen(function* () {
      const { root, services, asked, provider } = yield* setup
      provider.answers = 1
      const run = Check.check.pipe(
        Effect.provide([
          DefaultSegmenter.layer,
          TempRepo.layer(root, { models: { decision: "openrouter/gpt" }, include: ["*.py"], concurrency: 1 })
        ]),
        Effect.provide(services)
      )
      const failure = yield* Effect.flip(run)
      assert.deepInclude(failure, { _tag: "ProviderError", problem: "Credits" })
      assert.deepEqual(asked, [3])

      provider.answers = Infinity
      const result = yield* run
      assert.deepEqual(asked, [3, 2, 1])
      assert.isEmpty(Record.keys(result.files))
      assert.isUndefined(result.incompleteComparisons)
      assert.deepEqual(relations(result.contradictions ?? []), [
        "traits/a.trait traits/c.trait contradiction",
        "traits/b.trait traits/c.trait contradiction"
      ])
      const report = yield* Report.make(result).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      const snapshot = Snapshot.fromCheckResult({ checkResult: result, report })
      assert.deepEqual(snapshot.report.contradictions, result.contradictions)
      assert.lengthOf(Snapshot.filter(snapshot, { trait: "traits/a.trait" }).report.contradictions ?? [], 1)
    })
  )

  it.effect("finds the traits that duplicate or contradict one another, and asks again only about what changed", () =>
    Effect.gen(function* () {
      const { root, asked, detect } = yield* setup
      const first = yield* detect
      assert.deepEqual(relations(first.tensions), [
        "traits/a.trait traits/b.trait duplicate",
        "traits/a.trait traits/c.trait contradiction",
        "traits/b.trait traits/c.trait contradiction"
      ])
      assert.deepEqual(first.counts, { compared: 6, asked: 6, unanswered: 0 })
      assert.strictEqual(Number.sumAll(asked), 6)

      const second = yield* detect
      assert.deepEqual(second.tensions, first.tensions)
      assert.deepEqual(second.counts, { compared: 6, asked: 0, unanswered: 0 })
      assert.strictEqual(Number.sumAll(asked), 6)

      yield* TempRepo.write({
        root,
        file: "traits/c.trait",
        content: trait({ name: "c", subject: "Error classes", assertion: "End the name in Failure." })
      })
      const third = yield* detect
      assert.deepEqual(relations(third.tensions), ["traits/a.trait traits/b.trait duplicate"])
      assert.deepEqual(third.counts, { compared: 6, asked: 3, unanswered: 0 })
    })
  )

  it.effect("takes traits with the same claim as duplicates without asking", () =>
    Effect.gen(function* () {
      const { root, asked, detect } = yield* setup
      yield* TempRepo.write({
        root,
        file: "traits/e.trait",
        content: trait({ name: "e", subject: "Pipelines", assertion: "Start with pipe." })
      })
      const { tensions } = yield* detect
      assert.include(relations(tensions), "traits/d.trait traits/e.trait duplicate")
      assert.strictEqual(Number.sumAll(asked), 9)
    })
  )

  it.effect("compares only the pairs that hold a trait in focus", () =>
    Effect.gen(function* () {
      const { services } = yield* setup
      const traits = yield* Trait.traits.pipe(Effect.provide(services))
      const draft = yield* Trait.pin({
        path: "traits/new.trait",
        content: { ...traits[0]!.content, assertion: "Never end the name in Error." }
      })
      const detection = yield* Tension.detect({
        traits: [...traits, draft],
        focus: new Set([draft.pin.path])
      }).pipe(Effect.provide(services))
      assert.strictEqual(detection.counts.compared, 4)
      assert.deepEqual(relations(detection.tensions), [
        "traits/a.trait traits/new.trait contradiction",
        "traits/b.trait traits/new.trait contradiction",
        "traits/c.trait traits/new.trait duplicate",
        "traits/d.trait traits/new.trait contradiction"
      ])
    })
  )

  it.effect(
    "compares the traits a change would write with the traits it keeps, and not with the ones it replaces",
    () =>
      Effect.gen(function* () {
        const { services, asked } = yield* setup
        const tensions = yield* pipe(
          [
            {
              before: ["traits/a.trait", "traits/b.trait"],
              after: [
                {
                  trait: {
                    name: "b",
                    purpose: "Consistency.",
                    subject: "Error classes",
                    assertion: "Always end in Error."
                  }
                }
              ],
              reason: "Merge the duplicates."
            },
            {
              after: [
                {
                  directory: "src.traits",
                  trait: { name: "e", purpose: "Consistency.", assertion: "Start with pipe." }
                }
              ],
              reason: "Add."
            }
          ],
          S.decodeEffect(S.Array(Evolution.EvolveInput)),
          Effect.flatMap(Effect.forEach(Evolution.PlacedChange.fromEvolveInput, { concurrency: 1 })),
          Effect.tap((placed) =>
            Effect.sync(() =>
              assert.deepEqual(
                Array.map(placed, (change) => Array.map(change.proposed, (change) => change.pin.path)),
                [["traits/b.trait"], ["src.traits/e.trait"]]
              )
            )
          ),
          Effect.flatMap(Tension.detectChanges),
          Effect.provide(services)
        )
        assert.deepEqual(relations(tensions), [
          "traits/b.trait traits/c.trait contradiction",
          "src.traits/e.trait traits/c.trait contradiction"
        ])
        assert.strictEqual(Number.sumAll(asked), 5)
      })
  )

  it("recognizes .trait files regardless of directory", () => {
    assert.isTrue(Trait.TraitLocation.isFile("src/traits/a.trait"))
    assert.isTrue(Trait.TraitLocation.isFile("std.traits/a.trait"))
    assert.isFalse(Trait.TraitLocation.isFile("a.trait.md"))
    assert.isFalse(Trait.TraitLocation.isFile("src/a.trait.md"))
    assert.isTrue(Trait.TraitLocation.isFile("src/traits/nested/a.trait"))
    assert.isTrue(Trait.TraitLocation.isFile("a.trait"))
    assert.isFalse(Trait.TraitLocation.isFile("traits/a.md"))
  })

  it.effect("reports inconclusive classifications as uncertain instead of as tensions", () =>
    Effect.gen(function* () {
      const { services, detect } = yield* setup
      yield* detect
      yield* SqlClient.SqlClient.use((db) => db`UPDATE comparisons SET probability = 0.5`).pipe(
        Effect.provide(services)
      )
      const result = yield* detect
      assert.isEmpty(result.tensions)
      assert.lengthOf(result.uncertain, 3)
      assert.strictEqual(result.counts.asked, 0)
    })
  )

  it.effect("remembers explicit dismissals and rechecks changed claims", () =>
    Effect.gen(function* () {
      const { root, services, detect } = yield* setup
      const initial = yield* detect
      yield* Tension.dismiss([
        {
          first: WorkspacePath.make("traits/b.trait"),
          second: WorkspacePath.make("traits/a.trait"),
          reason: Reason.make("Different scopes.")
        }
      ]).pipe(Effect.provide(services))
      const reviewed = yield* detect
      assert.strictEqual(reviewed.counts.asked, 0)
      assert.deepEqual(reviewed.dismissed, [{ tension: initial.tensions[0], reason: "Different scopes." }])
      assert.deepEqual(reviewed.tensions, Array.drop(initial.tensions, 1))
      yield* TempRepo.write({
        root,
        file: "traits/a.trait",
        content: trait({ name: "a", subject: "Exported error classes", assertion: "Always end the name in Error." })
      })
      const changed = yield* detect
      assert.isEmpty(changed.dismissed)
      assert.lengthOf(changed.tensions, 3)
    })
  )

  it.effect("never dismisses identical claims", () =>
    Effect.gen(function* () {
      const { root, detect, services } = yield* setup
      yield* TempRepo.write({
        root,
        file: "traits/e.trait",
        content: trait({ name: "e", subject: "Pipelines", assertion: "Start with pipe." })
      })
      const initial = yield* detect
      yield* Tension.dismiss([
        {
          first: WorkspacePath.make("traits/d.trait"),
          second: WorkspacePath.make("traits/e.trait"),
          reason: Reason.make("Ignore.")
        }
      ]).pipe(Effect.provide(services))
      const after = yield* detect
      assert.isEmpty(after.dismissed)
      assert.deepEqual(after.tensions, initial.tensions)
    })
  )

  it.effect("prunes comparisons of traits as they no longer are", () =>
    Effect.gen(function* () {
      const { root, services, detect } = yield* setup
      yield* detect
      yield* TempRepo.write({
        root,
        file: "traits/c.trait",
        content: trait({ name: "c", subject: "Error classes", assertion: "End in Failure." })
      })
      const prune = (dryRun: boolean) => Comparison.pruneComparisons({ dryRun }).pipe(Effect.provide(services))
      const preview = yield* prune(true)
      assert.deepEqual(preview, { unreachable: 3, kept: 3 })
      const pruned = yield* prune(false)
      assert.deepEqual(pruned, preview)
      const saved = yield* TestDatabase.count("comparisons").pipe(Effect.provide(services))
      assert.strictEqual(saved, 3)
    })
  )
})
