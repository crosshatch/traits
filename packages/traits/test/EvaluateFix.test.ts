import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, Schema as S } from "effect"

import * as Agent from "../Agent/Agent.ts"
import { fixViolations } from "../Cli/commands/evaluate.ts"
import * as Report from "../Report/index.ts"
import * as TempRepo from "./TempRepo.ts"

const incomplete = {
  path: "other.ts",
  incomplete: [{ trait: "example", reason: { _tag: "BudgetExhausted" } }]
} as const
const report = S.decodeEffect(Report.Report)({
  files: [incomplete, { path: "file.ts", violations: [{ trait: "example", adherence: 0.1, threshold: 0.5 }] }],
  guidance: { example: { purpose: "Explain why.", assertion: "Check this." } }
})

describe("evaluate --fix", () => {
  it.effect("sends the full report once to the edit command in the workspace", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({ "file.ts": "before" })
      const findings = yield* report
      const workspace = TempRepo.layer(root, {
        agent: {
          command: process.execPath,
          args: [
            "-e",
            "const fs = require('node:fs'); fs.appendFileSync('file.ts', fs.readFileSync(0)); console.log(process.argv[1])"
          ],
          edit: ["edited"]
        }
      })
      const reply = yield* fixViolations(findings).pipe(Effect.provide(Agent.layer.pipe(Layer.provide(workspace))))
      const content = yield* fs.readFileString(`${root}/file.ts`)
      const prompt = yield* Report.toPrompt(findings)
      assert.strictEqual(reply, "edited")
      assert.strictEqual(content, `before${prompt}`)
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  )

  it.effect("skips incomplete-only runs and propagates agent failures", () => {
    const error = new Agent.AgentError({ message: "edit disabled" })
    return Effect.gen(function* () {
      const findings = yield* report
      const unfinished = yield* S.decodeEffect(Report.Report)({ files: [incomplete], guidance: {} })
      const skipped = yield* fixViolations(unfinished)
      assert.isUndefined(skipped)
      const failure = yield* Effect.flip(fixViolations(findings))
      assert.strictEqual(failure, error)
    }).pipe(
      Effect.provideService(Agent.Agent, {
        run: () => error
      })
    )
  })
})
