import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as DecisionModel from "effect/ai/DecisionModel"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Record from "effect/Record"
import * as String from "effect/String"
import * as Struct from "effect/Struct"

import { Agent } from "../Agent/index.ts"
import { pruneAssessments } from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import * as Database from "../Database/index.ts"
import { GitFiles } from "../Git/index.ts"
import { FilePin } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TempStore from "./TempStore.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"

const trait = "---\nname: example\npurpose: Example\nassertion: Check this.\n---\n"
const earlier = String.repeat("0", 64)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Prune", (it) => {
  it.effect("deletes only what a check of the checkout cannot find, and nothing on a dry run", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "a", "traits/example.md": trait })
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const file = yield* FilePin.fromInput({ path: "a.ts", content: "a" })
        const { pin } = yield* Trait.read("traits/example.md")
        const current = {
          path: "a.ts",
          model: "openai/gpt",
          fileDigest: file.digest,
          criteriaDigest: pin.digest,
          assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
        } satisfies TestDatabase.SavedAssessment
        yield* TestDatabase.seed([
          current,
          { ...current, fileDigest: earlier },
          { ...current, criteriaDigest: earlier },
          { ...current, fileDigest: String.repeat("1", 64), complete: false as const },
          { ...current, path: "gone.ts" },
          { ...current, criteriaDigest: String.repeat("2", 64) },
          { ...current, model: "openai/other" },
          { ...current, path: "gone.ts", criteriaDigest: String.repeat("2", 64), model: "openai/other" }
        ])
        const prune = (dryRun: boolean) => pruneAssessments({ dryRun })
        const key = Struct.omit<TestDatabase.SavedAssessment, ["assessment"]>(["assessment"])
        const saved = Effect.map(TestDatabase.assessments, Array.map(key))
        const all = yield* saved
        assert.lengthOf(all, 8)

        const unreachable = { file: 2, model: 1, superseded: 4, kept: 1 }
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
        assert.deepEqual(again, { file: 0, model: 0, superseded: 0, kept: 1 })
        const kept = yield* saved
        assert.deepEqual(kept, [key(current)])
      }).pipe(Effect.provide([TempRepo.layer(root), TestDatabase.layerFromDirectory(root)]))
    })
  )

  it.effect("keeps what is reachable when there are more assessments than one page", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "a", "traits/example.md": trait })
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const file = yield* FilePin.fromInput({ path: "a.ts", content: "a" })
        const { pin } = yield* Trait.read("traits/example.md")
        const [model] = yield* db.insert(T.models).values({ provider: "openai", model: "gpt" }).returning()
        assert.isDefined(model)
        yield* db.insert(T.assessments).values(
          Array.makeBy(1200, (index: number) => ({
            path: index % 3 === 0 ? "gone.ts" : "a.ts",
            model: model.id,
            fileDigest: index === 700 ? file.digest : `${index}`,
            criteriaDigest: pin.digest,
            complete: true
          }))
        )
        const pruned = yield* pruneAssessments({ dryRun: false })
        assert.deepEqual(pruned, { file: 400, model: 0, superseded: 799, kept: 1 })
        const left = yield* db.select({ fileDigest: T.assessments.fileDigest }).from(T.assessments)
        assert.deepEqual(left, [{ fileDigest: file.digest }])
      }).pipe(Effect.provide([TempRepo.layer(root), TestDatabase.layerFromDirectory(root)]))
    })
  )

  it.effect("leaves everything a following check reuses, so it asks the model nothing", () =>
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
      const runCheck = Check.check.pipe(
        Effect.provide(GitFiles.layer, { local: true }),
        Effect.provide(
          Layer.effect(
            DecisionModel.DecisionModel,
            DecisionModel.make({
              decide: (request) => {
                questions++
                return Effect.succeed({
                  answers: Record.map(request.decisions, () => ({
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
        )
      )
      yield* Effect.gen(function* () {
        const db = yield* Database.Database
        const first = yield* runCheck
        const asked = questions
        assert.isAbove(asked, 0)
        yield* TempRepo.write({ root, file: "a.ts", content: "const a = 3\n" })
        yield* fs.remove(`${root}/traits/other.md`)
        const second = yield* runCheck
        const reasked = questions
        assert.isAbove(reasked, asked)
        const before = yield* db.$count(T.assessments)
        const pruned = yield* Effect.provide(pruneAssessments({ dryRun: false }), GitFiles.layer, { local: true })
        assert.isAbove(pruned.superseded, 0)
        const after = yield* db.$count(T.assessments)
        assert.strictEqual(after, pruned.kept)
        assert.isBelow(after, before)
        const third = yield* runCheck
        assert.strictEqual(questions, reasked)
        assert.deepEqual(third, second)
        assert.notDeepEqual(first.files, second.files)
      }).pipe(
        Effect.provide(
          Layer.mergeAll(TestDatabase.layerFromDirectory(root), TempStore.layer, DefaultSegmenter.layer).pipe(
            Layer.provideMerge(TempRepo.layer(root))
          )
        ),
        Effect.provideService(Agent, TestAgent.unexpected)
      )
    })
  )
})
