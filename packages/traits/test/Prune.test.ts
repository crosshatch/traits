import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Record, String, Struct } from "effect"
import { DecisionModel } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import { Agent } from "../Agent/index.ts"
import * as Database from "../Database/index.ts"
import * as Evaluation from "../Evaluation/index.ts"
import * as Input from "../Input/index.ts"
import { Money } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"

const trait = "---\nname: example\npurpose: Example\nassertion: Check this.\n---\n"
const earlier = String.repeat("0", 64)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Prune", (it) => {
  it.effect("deletes only what evaluation of the checkout cannot find, and nothing on a dry run", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "a", "traits/example.md": trait })
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const file = yield* Input.pin({ path: "a.ts", content: "a" })
        const { file: pinned } = yield* Trait.read("traits/example.md")
        const current = {
          path: "a.ts",
          traitPath: "traits/example.md",
          model: "openai/gpt",
          fileDigest: file.digest,
          traitDigest: pinned.digest,
          assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
        } satisfies TestDatabase.SavedAssessment
        const earlierFile = { ...current, fileDigest: earlier }
        const earlierTrait = { ...current, traitDigest: earlier }
        const partial = { ...current, fileDigest: String.repeat("1", 64), complete: false as const }
        yield* TestDatabase.seed([
          current,
          earlierFile,
          earlierTrait,
          partial,
          { ...current, path: "gone.ts" },
          { ...current, traitPath: "traits/gone.md" },
          { ...current, model: "openai/other" },
          { ...current, path: "gone.ts", traitPath: "traits/gone.md", model: "openai/other" }
        ])
        const prune = (dryRun: boolean) => Database.Prune.assessments({ dryRun }).pipe(Evaluation.fromFs)
        const key = Struct.omit<TestDatabase.SavedAssessment, ["assessment"]>(["assessment"])
        const saved = Effect.map(TestDatabase.assessments, Array.map(key))
        const all = yield* saved
        assert.lengthOf(all, 8)

        const unreachable = { file: 2, trait: 1, model: 1, superseded: 3, kept: 1 }
        const preview = yield* prune(true)
        assert.deepEqual(preview, unreachable)
        const untouched = yield* saved
        assert.deepEqual(untouched, all)
        const models = yield* db.$count(T.models)
        assert.strictEqual(models, 2)

        const pruned = yield* prune(false)
        assert.deepEqual(pruned, unreachable)
        const left = yield* saved
        assert.deepEqual(left, [key(current)])
        const remaining = yield* db.select({ model: T.models.model }).from(T.models)
        assert.deepEqual(remaining, [{ model: "gpt" }])
        const segments = yield* db.$count(T.segments)
        assert.strictEqual(segments, 1)

        const again = yield* prune(false)
        assert.deepEqual(again, { file: 0, trait: 0, model: 0, superseded: 0, kept: 1 })
        const kept = yield* saved
        assert.deepEqual(kept, [key(current)])
      }).pipe(Effect.provide([TempRepo.layer(root), TestDatabase.layerAt(root)]))
    })
  )

  it.effect("keeps what is reachable when there are more assessments than one page", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "a", "traits/example.md": trait })
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const file = yield* Input.pin({ path: "a.ts", content: "a" })
        const { file: pinned } = yield* Trait.read("traits/example.md")
        const [model] = yield* db.insert(T.models).values({ provider: "openai", model: "gpt" }).returning()
        assert.isDefined(model)
        const row = (index: number) => ({
          path: index % 3 === 0 ? "gone.ts" : "a.ts",
          traitPath: "traits/example.md",
          model: model.id,
          fileDigest: index === 700 ? file.digest : `${index}`,
          traitDigest: pinned.digest,
          complete: true
        })
        yield* db.insert(T.assessments).values(Array.makeBy(1200, row))
        const pruned = yield* Database.Prune.assessments({ dryRun: false }).pipe(Evaluation.fromFs)
        assert.deepEqual(pruned, { file: 400, trait: 0, model: 0, superseded: 799, kept: 1 })
        const left = yield* db.select({ fileDigest: T.assessments.fileDigest }).from(T.assessments)
        assert.deepEqual(left, [{ fileDigest: file.digest }])
      }).pipe(Effect.provide([TempRepo.layer(root), TestDatabase.layerAt(root)]))
    })
  )

  it.effect("leaves everything a following evaluation reuses, so it asks the model nothing", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({
        ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n",
        "a.ts": "const a = 1\n",
        "b.ts": "const b = 2\n",
        "traits/example.md": trait,
        "traits/other.md": String.replace(trait, "example", "other")
      })
      let questions = 0
      const evaluate = Evaluation.evaluateFromFs.pipe(
        Effect.provide(
          Layer.effect(
            DecisionModel.DecisionModel,
            DecisionModel.make({
              decide: ({ decisions }) => {
                questions++
                return Effect.succeed({
                  answers: Record.map(decisions, () => ({
                    _tag: "Classify" as const,
                    label: "compliant",
                    probabilities: { compliant: 1, violation: 0, "not-applicable": 0 }
                  })),
                  metadata: { openrouter: { cost: 1 } },
                  usage: { inputTokens: 1, outputTokens: 0 }
                })
              }
            })
          )
        )
      )
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const first = yield* evaluate
        const asked = questions
        assert.isAbove(asked, 0)
        yield* TempRepo.write({ root, file: "a.ts", content: "const a = 3\n" })
        yield* fs.remove(`${root}/traits/other.md`)
        const second = yield* evaluate
        const reasked = questions
        assert.isAbove(reasked, asked)
        const before = yield* db.$count(T.assessments)
        const pruned = yield* Database.Prune.assessments({ dryRun: false }).pipe(Evaluation.fromFs)
        assert.isAbove(pruned.trait, 0)
        assert.isAbove(pruned.superseded, 0)
        const after = yield* db.$count(T.assessments)
        assert.strictEqual(after, pruned.kept)
        assert.isBelow(after, before)
        const third = yield* evaluate
        assert.strictEqual(questions, reasked)
        assert.deepEqual(third, second)
        assert.notDeepEqual(first.files, second.files)
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            TestDatabase.storeAt(root),
            TempAllowance.layer(Money.Usd.make(100)),
            DefaultSegmenter.layer
          ).pipe(Layer.provideMerge(TempRepo.layer(root)))
        ),
        Effect.provideService(Agent, TestAgent.unexpected)
      )
    })
  )
})
