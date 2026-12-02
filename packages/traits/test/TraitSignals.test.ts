import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, pipe, String } from "effect"

import * as Input from "../Input/Input.ts"
import type { InputRange } from "../Input/InputRange.ts"
import type { Trait } from "../Trait/Trait.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { containsSignal, searched, TraitSignal } from "../Trait/TraitSignals.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { half, name, trait, workspace } from "./_memoryWorkspace.ts"

/** The text of a trait file whose frontmatter holds these signals, written on one line. */
const fileWith = (signals: string) => `---\nname: a-trait\nsignals: ${signals}\npurpose: Why.\n---\n`

const paging = trait({
  name: "bounded-pages",
  subject: "Paged results.",
  signals: ["paginat", "cursor"],
  assertion: "Every page has a size limit."
})

/** Applies every subject, and finds every assertion to hold. */
const always = () => 0.9

/** Splits a file into its lines, one segment each, leaving out empty ones. */
const byLine = Effect.succeed((_: string, text: string) =>
  pipe(
    String.split(text, "\n"),
    Array.reduce({ start: 0, ranges: Array.empty<InputRange>() }, ({ ranges, start }, line) => ({
      start: start + line.length + 1,
      ranges: String.isEmpty(line) ? ranges : Array.append(ranges, { start, end: start + line.length })
    })),
    ({ ranges }) => ranges
  )
)

/** The texts whose subject the model was asked about, in a run with these files. */
const subjectsAsked = Effect.fnUntraced(function* (files: Record<string, string>, traits: ReadonlyArray<Trait>) {
  const { layer, project, requests } = yield* workspace({ files, own: traits, answer: always })
  yield* TraitRun.run({ files: project, segmentation: byLine, selections: [], threshold: half }).pipe(
    Effect.provide(layer)
  )
  const made = yield* requests
  return pipe(
    made,
    Array.flatten,
    Array.filter(({ subject }) => subject !== undefined),
    Array.map(({ target }) => target),
    // Segments and files are checked a few at a time, so they are asked about in no set order.
    Array.sort(String.Order)
  )
})

describe("a trait's signals", () => {
  it.effect.each([
    ["one signal", '"paginat"', "paginat"],
    ["a list of signals", '["paginat", "Cursor"]', ["paginat", "Cursor"]]
  ] as const)("are read as %s, and read back as they were written", ([, written, expected]) =>
    Effect.gen(function* () {
      const parsed = yield* TraitFile.parse(fileWith(written))
      expect(parsed.signals).toEqual(expected)
      const again = yield* TraitFile.parse(TraitFile.serialize(parsed))
      expect(again).toEqual(parsed)
    })
  )

  it.effect.each([
    ["an empty list", "[]"],
    ["a blank signal in a list", '["paginat", " "]']
  ] as const)("are rejected when they are %s", ([, written]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(TraitFile.parse(fileWith(written)))
      expect(error.message).toContain('["signals"]')
    })
  )

  it("are found in the path or the text, any one being enough, whatever the letter case", () => {
    const signalled = containsSignal([TraitSignal.make("paginat"), TraitSignal.make("Cursor")])
    expect(
      Array.map(
        [
          searched({ path: "a.ts", text: "const Paginated = 1" }),
          searched({ path: "a.ts", text: "nextCURSOR()" }),
          searched({ path: "lib/pagination/a.ts", text: "const a = 1" }),
          searched({ path: "a.ts", text: "const page = 1" })
        ],
        signalled
      )
    ).toEqual([true, true, true, false])
  })

  it.effect("leave a trait out of the segments that contain none of them, without asking the model", () =>
    Effect.gen(function* () {
      const asked = yield* subjectsAsked({ "a.ts": "const Paginated = 1\nconst a = 1\nnextCursor()\n" }, [paging])
      expect(asked).toEqual(["const Paginated = 1", "nextCursor()"])
    })
  )

  it.effect("let a trait through to every segment of a file whose path contains one", () =>
    Effect.gen(function* () {
      const text = "const a = 1\nconst b = 2\n"
      const asked = yield* subjectsAsked({ "pagination/a.ts": text, "b.ts": text }, [paging])
      expect(asked).toEqual(["const a = 1", "const b = 2"])
    })
  )

  it.effect("let a trait through to a segment that contains an anchor or a signal, either being enough", () =>
    Effect.gen(function* () {
      const both = trait({ ...paging, anchors: "takeWhile(" })
      const text = "takeWhile(ok)\nconst a = 1\nconst cursor = 0\nTAKEWHILE(ok)\n"
      const asked = yield* subjectsAsked({ "a.ts": text }, [both])
      expect(asked).toEqual(["const cursor = 0", "takeWhile(ok)"])
    })
  )

  it.effect("let a trait through to an input checked on its own when its path contains one", () =>
    Effect.gen(function* () {
      const root = new URL("file:///workspace/")
      const { layer } = yield* workspace({ files: {}, own: [], answer: always })
      const checkAt = Effect.fnUntraced(function* (path: string) {
        const input = yield* Input.select(
          "after",
          { uri: new URL(path, root), text: "const a = 1\n" },
          { start: 0, end: 11 }
        )
        const { checks } = yield* TraitRun.checkInput({
          traits: [{ reference: name("bounded-pages"), trait: paging }],
          input,
          root,
          threshold: half
        }).pipe(Effect.provide(layer))
        return checks.length
      })
      expect([yield* checkAt("pagination.ts"), yield* checkAt("a.ts")]).toEqual([1, 0])
    })
  )
})
