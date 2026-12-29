import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Match, Number, Path, pipe, Record, Schema as S, String } from "effect"
import { DecisionModel } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import { Agent } from "../Agent/index.ts"
import { AllowanceStore } from "../Allowance/index.ts"
import * as Check from "../Check/index.ts"
import * as Comparison from "../Comparison/index.ts"
import * as Database from "../Database/index.ts"
import * as Evolution from "../Evolution/index.ts"
import * as Report from "../Report/index.ts"
import { Snapshot } from "../Review/index.ts"
import { Money } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { T } from "../Tables/index.ts"
import * as Tension from "../Tension/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"

const trait = (fields: { readonly name: string; readonly subject: string; readonly assertion: string }) =>
  `---\nname: ${fields.name}\npurpose: Consistency.\nsubject: ${fields.subject}\nassertion: ${fields.assertion}\n---\n`

const files = {
  "traits/a.md": trait({ name: "a", subject: "Error classes", assertion: "Always end the name in Error." }),
  "traits/b.md": trait({ name: "b", subject: "Error classes", assertion: "Always give the name an Error suffix." }),
  "traits/c.md": trait({ name: "c", subject: "Error classes", assertion: "Never end the name in Error." }),
  "traits/d.md": trait({ name: "d", subject: "Pipelines", assertion: "Start with pipe." })
}

/** Relates two traits by the words of the second one's assertion, and counts the questions of each request. */
const decisionModel = (requests: Array<number>) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    DecisionModel.make({
      decide: ({ decisions }) =>
        Effect.sync(() => {
          requests.push(Record.size(decisions))
          return {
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
          }
        })
    })
  )

const setup = Effect.fnUntraced(function* (
  agent: (typeof Agent.Service)["run"] = () => Effect.die("Unexpected agent call")
) {
  const root = yield* TempRepo.make(files)
  const asked: Array<number> = []
  const services = yield* Layer.build(
    Layer.mergeAll(
      TraitsSession.layer,
      TempRepo.layer(root),
      decisionModel(asked),
      Layer.succeed(Agent, TestAgent.make(agent))
    ).pipe(Layer.provideMerge(TestDatabase.layerLockAt(root)))
  )
  yield* AllowanceStore.set(undefined, Money.Unlimited).pipe(Effect.provide(services))
  const detect = Effect.gen(function* () {
    const traits = yield* Trait.traits
    return yield* Tension.detect({ traits })
  }).pipe(Effect.provide(services))
  return { root, services, asked, detect }
})

const relations = Array.map((tension: Tension.Tension) => `${tension.first} ${tension.second} ${tension.relation}`)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Tension", (it) => {
  it.effect("resumes after allowance exhaustion without repeating completed comparisons", () =>
    Effect.gen(function* () {
      const { root, services, asked } = yield* setup()
      const limit = Money.Usd.make(1)
      yield* AllowanceStore.set(Money.Unlimited, limit).pipe(Effect.provide(services))
      const run = Check.check.pipe(
        Effect.provide([
          DefaultSegmenter.layer,
          TempRepo.layer(root, { models: { decision: "openrouter/gpt" }, include: ["*.py"], concurrency: 1 })
        ]),
        Effect.provide(services)
      )
      const failure = yield* Effect.flip(run)
      assert.deepInclude(failure, { _tag: "AllowanceError", reason: { _tag: "Exhausted" } })
      assert.deepEqual(asked, [3])

      yield* AllowanceStore.set(limit, Money.Unlimited).pipe(Effect.provide(services))
      const result = yield* run
      assert.deepEqual(asked, [3, 2, 1])
      assert.isEmpty(Record.keys(result.files))
      assert.isUndefined(result.incompleteComparisons)
      assert.deepEqual(relations(result.contradictions ?? []), [
        "traits/a.md traits/c.md contradiction",
        "traits/b.md traits/c.md contradiction"
      ])
      const report = yield* Report.make(result).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      const snapshot = Snapshot.fromCheckResult({ checkResult: result, report })
      assert.deepEqual(snapshot.report.contradictions, result.contradictions)
      assert.lengthOf(Snapshot.filter(snapshot, { trait: "traits/a.md" }).report.contradictions ?? [], 1)
    })
  )

  it.effect("finds the traits that duplicate or contradict one another, and asks again only about what changed", () =>
    Effect.gen(function* () {
      const { root, asked, detect } = yield* setup()
      const first = yield* detect
      assert.deepEqual(relations(first.tensions), [
        "traits/a.md traits/b.md duplicate",
        "traits/a.md traits/c.md contradiction",
        "traits/b.md traits/c.md contradiction"
      ])
      assert.deepEqual(first.counts, { compared: 6, asked: 6, unanswered: 0 })
      assert.strictEqual(Number.sumAll(asked), 6)

      const second = yield* detect
      assert.deepEqual(second.tensions, first.tensions)
      assert.deepEqual(second.counts, { compared: 6, asked: 0, unanswered: 0 })
      assert.strictEqual(Number.sumAll(asked), 6)

      yield* TempRepo.write({
        root,
        file: "traits/c.md",
        content: trait({ name: "c", subject: "Error classes", assertion: "End the name in Failure." })
      })
      const third = yield* detect
      assert.deepEqual(relations(third.tensions), ["traits/a.md traits/b.md duplicate"])
      assert.deepEqual(third.counts, { compared: 6, asked: 3, unanswered: 0 })
    })
  )

  it.effect("takes traits with the same claim as duplicates without asking", () =>
    Effect.gen(function* () {
      const { root, asked, detect } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits/e.md",
        content: trait({ name: "e", subject: "Pipelines", assertion: "Start with pipe." })
      })
      const { tensions } = yield* detect
      assert.include(relations(tensions), "traits/d.md traits/e.md duplicate")
      assert.strictEqual(Number.sumAll(asked), 9)
    })
  )

  it.effect("compares only the pairs that hold a trait in focus", () =>
    Effect.gen(function* () {
      const { services } = yield* setup()
      const traits = yield* Trait.traits.pipe(Effect.provide(services))
      const draft = yield* Trait.pin({
        path: "traits/new.md",
        content: { ...traits[0]!.content, assertion: "Never end the name in Error." }
      })
      const detection = yield* Tension.detect({
        traits: [...traits, draft],
        focus: new Set([draft.pin.path])
      }).pipe(Effect.provide(services))
      assert.strictEqual(detection.counts.compared, 4)
      assert.deepEqual(relations(detection.tensions), [
        "traits/a.md traits/new.md contradiction",
        "traits/b.md traits/new.md contradiction",
        "traits/c.md traits/new.md duplicate",
        "traits/d.md traits/new.md contradiction"
      ])
    })
  )

  it.effect(
    "compares the traits a change would write with the traits it keeps, and not with the ones it replaces",
    () =>
      Effect.gen(function* () {
        const { services, asked } = yield* setup()
        const tensions = yield* pipe(
          [
            {
              before: ["traits/a.md", "traits/b.md"],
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
                [["traits/b.md"], ["src.traits/e.md"]]
              )
            )
          ),
          Effect.flatMap(Tension.detectChanges),
          Effect.provide(services)
        )
        assert.deepEqual(relations(tensions), [
          "traits/b.md traits/c.md contradiction",
          "src.traits/e.md traits/c.md contradiction"
        ])
        assert.strictEqual(Number.sumAll(asked), 5)
      })
  )

  it("recognizes traits only as Markdown directly inside traits directories", () => {
    assert.isTrue(Trait.TraitLocation.isFile("src/traits/a.md"))
    assert.isTrue(Trait.TraitLocation.isFile("std.traits/a.md"))
    assert.isFalse(Trait.TraitLocation.isFile("a.trait.md"))
    assert.isFalse(Trait.TraitLocation.isFile("src/a.trait.md"))
    assert.isFalse(Trait.TraitLocation.isFile("src/traits/nested/a.md"))
  })

  it.effect("applies the changes the agent proposes for traits in tension, and refuses ones outside them", () =>
    Effect.gen(function* () {
      let reply =
        '[{"action":{"_tag":"Replace","before":["traits/a.md","traits/b.md"],"after":[{"trait":{"name":"a","purpose":"Consistency.","subject":"Error classes","assertion":"Always end the name in Error."}}]},"reason":"Merge the duplicates."}]'
      const prompts: Array<string> = []
      const { root, services, detect } = yield* setup((request) => {
        prompts.push(request.prompt)
        return Effect.succeed(Array.join(["Reviewed the definitions.", "```json", reply, "```"], "\n"))
      })
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { tensions } = yield* detect
      const changes = yield* Tension.resolve(tensions).pipe(Effect.provide(services))
      assert.lengthOf(changes, 1)
      assert.include(prompts[0], "traits/c.md")
      const left = yield* fs.readDirectory(path.join(root, "traits"))
      assert.deepEqual(Array.sort(left, String.Order), ["a.md", "c.md", "d.md"])

      reply =
        '[{"action":{"_tag":"Replace","before":["traits/d.md"],"after":[{"trait":{"name":"d","purpose":"Test."}}]},"reason":"Revise."}]'
      const remaining = yield* detect
      const refused = yield* Tension.resolve(remaining.tensions).pipe(Effect.provide(services), Effect.flip)
      assert.deepInclude(refused, { _tag: "TensionResolutionError", reason: { _tag: "UnexpectedChange" } })
      const kept = yield* fs.exists(path.join(root, "traits/d.md"))
      assert.isTrue(kept)
    })
  )

  it.effect("says which traits were already replaced when a later change cannot be applied", () =>
    Effect.gen(function* () {
      const reply =
        '[{"action":{"_tag":"Replace","before":["traits/a.md","traits/b.md"],"after":[{"trait":{"name":"a","purpose":"Consistency.","subject":"Error classes","assertion":"Always end the name in Error."}}]},"reason":"Merge the duplicates."},{"action":{"_tag":"Replace","before":["traits/c.md"],"after":[{"trait":{"name":"d","purpose":"Consistency.","subject":"Error classes","assertion":"Never end the name in Error."}}]},"reason":"Rename."}]'
      const { services, detect } = yield* setup(() => Effect.succeed(reply))
      const { tensions } = yield* detect
      const failure = yield* Tension.resolve(tensions).pipe(Effect.provide(services), Effect.flip)
      assert.strictEqual(failure._tag, "TensionResolutionError")
      assert(failure._tag === "TensionResolutionError" && failure.reason._tag === "ChangeFailed")
      assert.deepEqual(failure.reason.applied, ["traits/a.md", "traits/b.md"])
      assert.deepEqual(failure.reason.cause.reason, { _tag: "AlreadyExists", path: "traits/d.md" })
    })
  )

  it.effect("keeps inconclusive classifications out of automatic resolution", () =>
    Effect.gen(function* () {
      const { services, detect } = yield* setup()
      yield* detect
      yield* Database.Database.use((db) => db.update(T.comparisons).set({ probability: 0.5 })).pipe(
        Effect.provide(services)
      )
      const result = yield* detect
      assert.isEmpty(result.tensions)
      assert.lengthOf(result.uncertain, 3)
      assert.strictEqual(result.counts.asked, 0)
    })
  )

  it.effect("remembers explicit dismissals, leaves deferred pairs open and rechecks changed claims", () =>
    Effect.gen(function* () {
      const reply = String.stripMargin(`
      |Here is my review.
      |[{"action":{"_tag":"Review","decision":"dismiss","first":"traits/b.md","second":"traits/a.md"},"reason":"Different scopes."},
      | {"action":{"_tag":"Review","decision":"defer","first":"traits/a.md","second":"traits/c.md"},"reason":"Needs a policy decision."}]
      `)
      const { root, services, detect } = yield* setup(() => Effect.succeed(reply))
      const initial = yield* detect
      yield* Tension.resolve(initial.tensions).pipe(Effect.provide(services))
      const reviewed = yield* detect
      assert.strictEqual(reviewed.counts.asked, 0)
      assert.deepEqual(reviewed.dismissed, [{ tension: initial.tensions[0], reason: "Different scopes." }])
      assert.deepEqual(reviewed.tensions, Array.drop(initial.tensions, 1))
      yield* TempRepo.write({
        root,
        file: "traits/a.md",
        content: trait({ name: "a", subject: "Exported error classes", assertion: "Always end the name in Error." })
      })
      const changed = yield* detect
      assert.isEmpty(changed.dismissed)
      assert.lengthOf(changed.tensions, 3)
    })
  )

  it.effect("rejects ambiguous answers and unreported pairs before making any change", () =>
    Effect.gen(function* () {
      const replacement =
        '{"action":{"_tag":"Replace","before":["traits/a.md"],"after":[{"trait":{"name":"a","purpose":"Test."}}]},"reason":"Revise."}'
      let reply = ""
      const { services, detect } = yield* setup(() => Effect.succeed(reply))
      const initial = yield* detect
      for (const invalid of [
        '[{"action":{"before":["traits/a.md"],"after":[{"trait":{"name":"a","purpose":"Test."}}]},"reason":"Missing tag."}]',
        '[{"action":{"_tag":"Review","decision":"defer","first":"traits/a.md","second":"traits/b.md","reason":"Nested reason."}}]',
        '[{"action":{"_tag":"Replace","before":["traits/a.md","traits/b.md"]},"reason":"Resolve."}]',
        '[{"action":{"_tag":"Replace","before":["traits/a.md"],"after":[{"trait":{"name":"a","purpose":"Test."}}]},"reason":"Revise."},{"action":{"_tag":"Replace","before":["traits/b.md"]},"reason":"Remove."}]',
        `[${replacement}] or []`,
        `{"changes":[${replacement}]}`,
        `[${replacement},{"action":{"_tag":"Review","decision":"dismiss","first":"traits/a.md","second":"traits/b.md"},"reason":"Already removed."}]`,
        `[${replacement},{"action":{"_tag":"Review","decision":"dismiss","first":"traits/c.md","second":"traits/d.md"},"reason":"Different."}]`
      ]) {
        reply = invalid
        const failure = yield* Tension.resolve(initial.tensions).pipe(Effect.provide(services), Effect.flip)
        assert.strictEqual(failure._tag, "TensionResolutionError")
        assert.deepEqual((yield* detect).tensions, initial.tensions)
      }
    })
  )

  it.effect("rejects a review prepared while a trait was changing", () =>
    Effect.gen(function* () {
      let directory = ""
      const platform = yield* Effect.context<FileSystem.FileSystem | Path.Path>()
      const { root, detect, services } = yield* setup(() =>
        TempRepo.write({
          root: directory,
          file: "traits/d.md",
          content: trait({ name: "d", subject: "Pipelines", assertion: "Start with the source." })
        }).pipe(Effect.provide(platform), Effect.orDie, Effect.as("[]"))
      )
      directory = root
      const initial = yield* detect
      const error = yield* Tension.resolve(initial.tensions).pipe(Effect.provide(services), Effect.flip)
      assert.deepInclude(error, { _tag: "TensionResolutionError", reason: { _tag: "TraitDefinitionsChanged" } })
    })
  )

  it.effect("never dismisses identical claims", () =>
    Effect.gen(function* () {
      const { root, detect, services } = yield* setup(() =>
        Effect.succeed(
          '[{"action":{"_tag":"Review","decision":"dismiss","first":"traits/d.md","second":"traits/e.md"},"reason":"Ignore."}]'
        )
      )
      yield* TempRepo.write({
        root,
        file: "traits/e.md",
        content: trait({ name: "e", subject: "Pipelines", assertion: "Start with pipe." })
      })
      const initial = yield* detect
      const error = yield* Tension.resolve(initial.tensions).pipe(Effect.provide(services), Effect.flip)
      assert.deepInclude(error, { _tag: "TensionResolutionError", reason: { _tag: "UnexpectedChange" } })
    })
  )

  it.effect("prunes comparisons of traits as they no longer are", () =>
    Effect.gen(function* () {
      const { root, services, detect } = yield* setup()
      yield* detect
      yield* TempRepo.write({
        root,
        file: "traits/c.md",
        content: trait({ name: "c", subject: "Error classes", assertion: "End in Failure." })
      })
      const prune = (dryRun: boolean) => Comparison.pruneComparisons({ dryRun }).pipe(Effect.provide(services))
      const preview = yield* prune(true)
      assert.deepEqual(preview, { unreachable: 3, kept: 3 })
      const pruned = yield* prune(false)
      assert.deepEqual(pruned, preview)
      const saved = yield* Database.Database.use((db) => db.$count(T.comparisons)).pipe(Effect.provide(services))
      assert.strictEqual(saved, 3)
    })
  )
})
