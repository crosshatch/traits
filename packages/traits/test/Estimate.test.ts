import { expect, it } from "@effect/vitest"
import { Array, Effect, Schema as S } from "effect"

import * as Estimate from "../Estimate/Estimate.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { answer, braces, half, name, trait, workspace } from "./_memoryWorkspace.ts"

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

it.effect(
  "estimates fewer subject requests and tokens when more subjects share a request and their criteria are said once",
  () =>
    Effect.gen(function* () {
      const many = Array.makeBy(120, (index) =>
        trait({
          name: `trait-${index}`,
          subject: `TypeScript if statements, ${index}.`,
          assertion: `Assertion ${index}.`
        })
      )
      const { layer, project } = yield* workspace({ files: { "a.ts": "if (x) { y() }" }, own: many, answer })
      const estimate = (subjectRequests: TraitRun.SubjectRequests) =>
        Estimate.estimate({ files: project, selections: [], threshold: half, subjectRequests }).pipe(
          Effect.provide(layer)
        )
      const earlier = yield* estimate({ questionsPerRequest: 50, criteria: "everyQuestion" })
      const batched = yield* estimate({ questionsPerRequest: 50, criteria: "once" })
      const now = yield* estimate({ questionsPerRequest: 128, criteria: "once" })
      // Only subjects are asked for certain: 120 of them, fifty to a request before and all in one now.
      expect(earlier.atLeast.requests).toBe(3)
      expect(batched.atLeast.requests).toBe(3)
      expect(now.atLeast.requests).toBe(1)
      // Saying what an answer means once saves its words on every question, and fewer requests send the task and the file fewer times.
      expect(batched.atLeast.inputTokens).toBeLessThan(earlier.atLeast.inputTokens)
      expect(now.atLeast.inputTokens).toBeLessThan(batched.atLeast.inputTokens)
      // Assertions are still asked fifty to a request.
      expect(now.atMost.requests - now.atLeast.requests).toBe(3)
    })
)
