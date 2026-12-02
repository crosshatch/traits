import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, pipe, Ref, String } from "effect"

import * as Input from "../Input/Input.ts"
import { containsAnchor, TraitAnchor } from "../Trait/TraitAnchors.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { TraitPreludeStep } from "../Trait/TraitPrelude.ts"
import * as Prelude from "../TraitRun/Prelude.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { half, name, trait, workspace } from "./_memoryWorkspace.ts"

/** The text of a trait file whose frontmatter holds these anchors, written on one line. */
const fileWith = (anchors: string) => `---\nname: a-trait\nanchors: ${anchors}\npurpose: Why.\n---\n`

const retries = trait({
  name: "bounded-retries",
  subject: "Retried operations.",
  anchors: ["retry(", "Schedule."],
  assertion: "Every retry is bounded."
})

/** Applies every subject, and finds every assertion to hold. */
const always = () => 0.9

describe("a trait's anchors", () => {
  it.effect.each([
    ["one anchor", '"retry("', "retry("],
    ["a list of anchors", '["retry(", "@Injectable"]', ["retry(", "@Injectable"]]
  ] as const)("are read as %s, and read back as they were written", ([, written, expected]) =>
    Effect.gen(function* () {
      const parsed = yield* TraitFile.parse(fileWith(written))
      expect(parsed.anchors).toEqual(expected)
      const again = yield* TraitFile.parse(TraitFile.serialize(parsed))
      expect(again).toEqual(parsed)
    })
  )

  it.effect.each([
    ["an empty list", "[]"],
    ["a blank anchor", '"  "'],
    ["a blank anchor in a list", '["retry(", ""]'],
    ["an anchor that is not text", "[1]"],
    ["longer than 200 characters", JSON.stringify(String.repeat(201)("x"))],
    ["a list of more than 50", JSON.stringify(Array.makeBy(51, (index) => `a${index}`))]
  ] as const)("are rejected when they are %s", ([, written]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(TraitFile.parse(fileWith(written)))
      expect(error.message).toContain('["anchors"]')
    })
  )

  it("are found as plain text, any one being enough, with letter case counting", () => {
    const anchored = containsAnchor([TraitAnchor.make("retry("), TraitAnchor.make("a.*b")])
    expect(Array.map(["x.retry(3)", "a.*b", "aXb", "RETRY(3)", ""], anchored)).toEqual([
      true,
      true,
      false,
      false,
      false
    ])
  })

  it.effect("leave a trait out of the segments that contain none of them, without asking the model", () =>
    Effect.gen(function* () {
      const text = "const s = Schedule.spaced(9)\nconst a = 1\nretry(op)\n"
      const { layer, project, requests } = yield* workspace({ files: { "a.ts": text }, own: [retries], answer: always })
      const segmentation = Effect.succeed(() => [
        { start: 0, end: 28 },
        { start: 29, end: 40 },
        { start: 41, end: 50 }
      ])
      const report = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(Array.map(report.files[0]?.checks ?? [], ({ lines }) => lines)).toEqual([
        { start: 1, end: 1 },
        { start: 3, end: 3 }
      ])
      const made = yield* requests
      const subjectsAsked = pipe(
        made,
        Array.flatten,
        Array.filter(({ subject }) => subject !== undefined),
        Array.map(({ target }) => target),
        // Segments are checked a few at a time, so they are asked about in no set order.
        Array.sort(String.Order)
      )
      expect(subjectsAsked).toEqual(["const s = Schedule.spaced(9)", "retry(op)"])
    })
  )

  it.effect("leave a trait out of a file that contains none of them, as its match patterns would", () =>
    Effect.gen(function* () {
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "const a = 1", "b.ts": "Retry(op)" },
        own: [retries],
        answer: always
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(Array.map(report.files, ({ checks }) => checks.length)).toEqual([0, 0])
      const made = yield* requests
      expect(made).toEqual([])
    })
  )

  it.effect(
    "are looked for in the whole file for a trait with a prelude, which is checked against the whole file",
    () =>
      Effect.gen(function* () {
        const prepared = trait({ ...retries, prelude: TraitPreludeStep.make("find the callers") })
        const { layer, project } = yield* workspace({
          files: { "a.ts": "const a = 1\nretry(op)\n", "b.ts": "const b = 2\n" },
          own: [prepared],
          answer: always
        })
        const tasks = yield* Ref.make<ReadonlyArray<string>>([])
        const agent: Prelude.PreludeAgentService = {
          carryOut: (task) => Ref.update(tasks, Array.append(task.file)).pipe(Effect.as({ found: "callers: none" }))
        }
        const segmentation = Effect.succeed((_: string, text: string) =>
          String.startsWith("const a")(text)
            ? [
                { start: 0, end: 11 },
                { start: 12, end: 21 }
              ]
            : [{ start: 0, end: text.length }]
        )
        const report = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
          Effect.provide(layer),
          Effect.provideService(Prelude.PreludeAgent, agent)
        )
        expect(
          Array.map(report.files, ({ checks }) => Array.map(checks, ({ verdict, lines }) => [verdict, lines]))
        ).toEqual([[["Holds", undefined]], []])
        const carriedOut = yield* Ref.get(tasks)
        expect(carriedOut).toEqual(["a.ts"])
      })
  )

  it.effect("leave a trait out of an input checked on its own when its text contains none of them", () =>
    Effect.gen(function* () {
      const root = new URL("file:///workspace/")
      const { layer } = yield* workspace({ files: {}, own: [], answer: always })
      const input = yield* Input.select(
        "after",
        { uri: new URL("a.ts", root), text: "retry(op)\nconst a = 1\n" },
        { start: 10, end: 21 }
      )
      const { checks } = yield* TraitRun.checkInput({
        traits: [{ reference: name("bounded-retries"), trait: retries }],
        input,
        root,
        threshold: half
      }).pipe(Effect.provide(layer))
      expect(checks).toEqual([])
    })
  )
})
