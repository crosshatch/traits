import { expect, it } from "@effect/vitest"
import { Effect, Schema as S } from "effect"

import * as Estimate from "../Estimate/Estimate.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { answer, braces, half, name, workspace } from "./_memoryWorkspace.ts"

const files = { "a.ts": "if (x) { y() }", "b.ts": "if (x) y() // BAD", "README.md": "# Title" }

it.effect("gives the least and the most a run can ask, without asking the model or remembering anything", () =>
  Effect.gen(function* () {
    const { layer, project, requests } = yield* workspace({ files, own: [braces], answer })
    const options = { files: project, selections: [], threshold: half }
    const before = yield* Estimate.estimate(options).pipe(Effect.provide(layer))
    const asked = yield* requests
    expect(asked).toEqual([])
    expect(before).toMatchObject({
      traits: [name("always-brace")],
      files: 3,
      skipped: 0,
      generated: 0,
      // The subject is asked about each file for certain, and the assertion too if it applies to each.
      atLeast: { requests: 3, remembered: 0 },
      atMost: { requests: 6, remembered: 0 }
    })
    expect(before.atLeast.inputTokens).toBeGreaterThan(0)
    expect(before.atMost.inputTokens).toBeGreaterThan(before.atLeast.inputTokens)

    // The README is not a subject match, so the run falls between the two.
    const report = yield* TraitRun.run(options).pipe(Effect.provide(layer))
    expect(report.usage).toMatchObject({ requests: 5, remembered: 0 })

    const after = yield* Estimate.estimate(options).pipe(Effect.provide(layer))
    expect(after.atLeast).toEqual({ requests: 0, inputTokens: 0, preludeTasks: 0, remembered: 5 })
    expect(after.atMost).toEqual(after.atLeast)
    const encoded = yield* S.encodeEffect(Estimate.Estimate)(before)
    expect(Estimate.format(encoded)).toContain("Would check 3 files against 1 traits.\nAt least: 3 requests, about ")
  })
)

it.effect("counts the files that would be skipped as generated apart from those that hold no text", () =>
  Effect.gen(function* () {
    const { layer, project } = yield* workspace({ files: { ...files, "logo.png": undefined }, own: [braces], answer })
    const withGenerated: TraitRun.Files = {
      ...project,
      paths: Effect.map(project.paths, ({ check }) => ({ check, generated: ["api/client/schema.ts"] }))
    }
    const estimate = yield* Estimate.estimate({ files: withGenerated, selections: [], threshold: half }).pipe(
      Effect.provide(layer)
    )
    expect(estimate).toMatchObject({ files: 3, skipped: 1, generated: 1 })
    const encoded = yield* S.encodeEffect(Estimate.Estimate)(estimate)
    expect(Estimate.format(encoded)).toContain(
      "Would check 3 files against 1 traits, and skip 1 files for holding no text and 1 files as generated.\n"
    )
  })
)
