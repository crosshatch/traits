import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as DecisionModel from "effect/ai/DecisionModel"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Record from "effect/Record"
import * as SqlClient from "effect/sql/SqlClient"
import * as String from "effect/String"

import { pruneAssessments } from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import { GitFiles } from "../Git/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as Trait from "../Trait/index.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TempStore from "./TempStore.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"

const trait = "---\nname: example\npurpose: Example\nassertion: Check this.\n---\n"
const earlier = String.repeat("0", 64)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Prune", (it) => {
  it.effect("refreshes boundaries on a dry run and deletes unreachable assessments only on a real run", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "a", "traits/example.trait": trait })
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        const segment = yield* TestDatabase.segmentDigest("a.ts", "a")
        const { pin } = yield* Trait.read("traits/example.trait")
        const held = { path: "a.ts", segment, criteria: pin.digest } satisfies TestDatabase.Pins
        const current = {
          of: held,
          model: "openai/gpt",
          scores: TestScores.make(1, 0.1)
        } satisfies TestDatabase.SavedDecision
        const gone = { ...held, path: "gone.ts", segment: String.repeat("1", 64) }
        const unheld = String.repeat("2", 64)
        const pass = { of: held } satisfies TestDatabase.SavedOverride
        yield* TestDatabase.seed({
          decisions: [
            current,
            { ...current, of: { ...held, segment: earlier } },
            { ...current, of: { ...held, criteria: earlier } },
            { ...current, of: gone },
            { ...current, of: { ...held, criteria: unheld } },
            { ...current, model: "openai/other" },
            { ...current, of: { ...gone, criteria: unheld }, model: "openai/other" }
          ],
          overrides: [pass, { of: { ...held, segment: earlier }, reason: "Verified" }, { of: gone }]
        })
        yield* db`INSERT INTO segmentBoundaries (path, digest, maxTokens, overlapTokens, ranges)
          SELECT DISTINCT path, digest, 3999, 128, '[{"start":0,"end":1}]' FROM segments WHERE digest != ${earlier}`
        const boundaries = db`SELECT path, maxTokens FROM segmentBoundaries ORDER BY path`
        const prune = (dryRun: boolean) => pruneAssessments({ dryRun })
        const saved = Effect.all([TestDatabase.decisions, TestDatabase.overrides], { concurrency: 1 })
        const all = yield* saved
        assert.lengthOf(all[0], 7)
        assert.lengthOf(all[1], 3)

        const unreachable = { file: 3, model: 1, superseded: 4, kept: 2 }
        const preview = yield* prune(true)
        assert.deepEqual(preview, unreachable)
        const before = yield* boundaries
        assert.deepEqual(before, [
          { path: "a.ts", maxTokens: 4000 },
          { path: "gone.ts", maxTokens: 3999 },
          { path: "traits/example.trait", maxTokens: 4000 }
        ])
        const untouched = yield* saved
        assert.deepEqual(untouched, all)
        const models = yield* TestDatabase.count("models")
        assert.strictEqual(models, 2)

        const pruned = yield* prune(false)
        assert.deepEqual(pruned, unreachable)
        const after = yield* boundaries
        assert.deepEqual(after, [{ path: "a.ts", maxTokens: 4000 }])
        const left = yield* saved
        assert.deepEqual(left, [[current], [pass]])
        const remaining = yield* db`SELECT model FROM models`
        assert.deepEqual(remaining, [{ model: "gpt" }])
        const segments = yield* TestDatabase.count("segments")
        assert.strictEqual(segments, 1)
        const criteria = yield* TestDatabase.count("criteria")
        assert.strictEqual(criteria, 1)

        const again = yield* prune(false)
        assert.deepEqual(again, { file: 0, model: 0, superseded: 0, kept: 2 })
        const kept = yield* saved
        assert.deepEqual(kept, [[current], [pass]])
      }).pipe(
        Effect.provide(
          Layer.mergeAll(TestDatabase.layerFromDirectory(root), DefaultSegmenter.layer).pipe(
            Layer.provideMerge(TempRepo.layer(root))
          )
        )
      )
    })
  )

  it.effect("keeps what is reachable when there are more assessments than one page", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "a", "traits/example.trait": trait })
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        const current = yield* TestDatabase.segmentDigest("a.ts", "a")
        const { pin } = yield* Trait.read("traits/example.trait")
        yield* TestDatabase.seed({
          decisions: Array.makeBy(1200, (index: number) => ({
            of: {
              path: index % 3 === 0 ? "gone.ts" : "a.ts",
              segment: index === 700 ? current : String.padStart(64, "0")(`${index}`),
              criteria: pin.digest
            },
            model: "openai/gpt",
            scores: TestScores.make(1, 0.9)
          }))
        })
        const pruned = yield* pruneAssessments({ dryRun: false })
        assert.deepEqual(pruned, { file: 400, model: 0, superseded: 799, kept: 1 })
        const left = yield* db`SELECT digest FROM segments`
        assert.deepEqual(left, [{ digest: current }])
      }).pipe(
        Effect.provide(
          Layer.mergeAll(TestDatabase.layerFromDirectory(root), DefaultSegmenter.layer).pipe(
            Layer.provideMerge(TempRepo.layer(root))
          )
        )
      )
    })
  )

  it.effect("leaves everything a following check reuses, so it asks the model nothing", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({
        ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n",
        "a.ts": "const a = 1\n",
        "b.ts": "const b = 2\n",
        "traits/example.trait": trait,
        "traits/other.trait": String.replace(trait, "example", "other")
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
        const first = yield* runCheck
        const asked = questions
        assert.isAbove(asked, 0)
        yield* TempRepo.write({ root, file: "a.ts", content: "const a = 3\n" })
        yield* fs.remove(`${root}/traits/other.trait`)
        const second = yield* runCheck
        const reasked = questions
        assert.isAbove(reasked, asked)
        const before = yield* TestDatabase.count("decisions")
        const pruned = yield* pruneAssessments({ dryRun: false }).pipe(
          Effect.provideService(Segmenter, { segment: () => assert.fail("Expected cached boundaries") }),
          Effect.provide(GitFiles.layer, { local: true })
        )
        assert.isAbove(pruned.superseded, 0)
        const after = yield* TestDatabase.count("decisions")
        assert.strictEqual(after, pruned.kept)
        assert.isBelow(after, before)
        const third = yield* runCheck
        assert.strictEqual(questions, reasked)
        assert.deepEqual(third, second)
        assert.notDeepEqual(first.files, second.files)
      }).pipe(
        Effect.provide(
          Layer.mergeAll(TestDatabase.layerFromDirectory(root), TempStore.layer, DefaultSegmenter.layer).pipe(
            Layer.provideMerge(TempRepo.layer(root, { include: ["*.ts"] }))
          )
        )
      )
    })
  )
})
