import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as String from "effect/String"

import { copyAssessments } from "../Local/index.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"

const saved = ({
  path,
  model,
  probability
}: {
  readonly path: string
  readonly model: string
  readonly probability: number
}) =>
  ({
    path,
    model,
    fileDigest: String.repeat("0", 64),
    criteriaDigest: String.repeat("1", 64),
    assessment: { segments: [{ scores: TestScores.make(1, probability) }] }
  }) satisfies TestDatabase.SavedAssessment

layer(NodeServices.layer)("copyAssessments", (it) => {
  it.effect("adds what the current database lacks under its own IDs and keeps what it already holds", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const theirs = yield* fs.makeTempDirectoryScoped()
      const ours = yield* fs.makeTempDirectoryScoped()
      const shared = saved({ path: "shared.ts", model: "openai/gpt", probability: 0.9 })
      const remote = [
        saved({ path: "remote.ts", model: "openai/other", probability: 0.3 }),
        saved({ path: "remote.ts", model: "openai/gpt", probability: 0.4 }),
        shared
      ]
      yield* TestDatabase.seed(remote).pipe(Effect.provide(TestDatabase.layerFromDirectory(theirs)))
      const own = saved({ path: "local.ts", model: "openai/gpt", probability: 0.1 })
      const held = saved({ path: "shared.ts", model: "openai/gpt", probability: 0.2 })
      const local = [own, held]
      yield* Effect.gen(function* () {
        yield* TestDatabase.seed(local)
        const added = yield* copyAssessments(theirs)
        assert.strictEqual(added, 2)
        const merged = yield* TestDatabase.assessments
        assert.sameDeepMembers(merged, [...local, remote[0], remote[1]])
        const again = yield* copyAssessments(theirs)
        assert.strictEqual(again, 0)
        const unchanged = yield* TestDatabase.assessments
        assert.deepEqual(unchanged, merged)
        yield* TestDatabase.seed([{ ...shared, baselined: true }]).pipe(
          Effect.provide(TestDatabase.layerFromDirectory(theirs))
        )
        const repeated = yield* copyAssessments(theirs)
        assert.strictEqual(repeated, 0)
        const marked = yield* TestDatabase.assessments
        assert.sameDeepMembers(marked, [own, { ...held, baselined: true }, remote[0], remote[1]])
      }).pipe(Effect.provide(TestDatabase.layerFromDirectory(ours)))
    })
  )
})
