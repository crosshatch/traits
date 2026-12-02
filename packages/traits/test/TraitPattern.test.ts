import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, pipe, Ref, Schema as S, String } from "effect"

import * as TraitFile from "../Trait/TraitFile.ts"
import type { TraitCodePattern } from "../Trait/TraitPattern.ts"
import { TraitPrelude } from "../Trait/TraitPrelude.ts"
import * as Prelude from "../TraitRun/Prelude.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { answer, half, trait, workspace } from "./_memoryWorkspace.ts"

/** An engine that finds each pattern as plain text, wherever it occurs, except those it is told it cannot check, and records each time it is asked, with every file and the patterns it is given for it. */
const textEngine = Effect.fnUntraced(function* (unchecked: ReadonlyArray<string> = []) {
  const asked = yield* Ref.make<
    ReadonlyArray<ReadonlyArray<{ readonly file: string; readonly patterns: ReadonlyArray<string> }>>
  >([])
  const engine: TraitRun.PatternEngineService = {
    find: (searches) =>
      Ref.update(asked, Array.append(Array.map(searches, ({ file, patterns }) => ({ file, patterns })))).pipe(
        Effect.as(
          Array.map(
            searches,
            ({ patterns, text }) =>
              new Map(
                pipe(
                  patterns,
                  Array.filter((pattern) => !Array.contains(unchecked, pattern)),
                  Array.map(
                    (pattern): [TraitCodePattern, ReadonlyArray<{ readonly start: number; readonly end: number }>] => [
                      pattern,
                      Array.flatMap(Array.range(0, text.length), (start) =>
                        pipe(text, String.slice(start), String.startsWith(pattern))
                          ? [{ start, end: start + pattern.length }]
                          : []
                      )
                    ]
                  )
                )
              )
          )
        )
      )
  }
  return { engine, asked: Ref.get(asked) }
})

const text = "import x from 'x'\nif (a) b() // BAD\nif (c) { d() }\n"
const segmentation = Effect.succeed(() => [
  { start: 0, end: 17 },
  { start: 18, end: 35 },
  { start: 36, end: 50 }
])
const branches = trait({
  name: "always-brace",
  subject: "TypeScript if statements.",
  pattern: "if (",
  assertion: "Every if body has braces."
})
const imports = trait({ name: "sorted-imports", subject: "README files.", pattern: "import ", assertion: "Sorted." })

/** Each check of the report's first file, as the trait it is of and the first line it covers. */
const checked = (report: TraitRun.Report) =>
  Array.map(report.files[0]?.checks ?? [], (check) => [check.trait.name, check.lines?.start])

describe("a trait's pattern", () => {
  it.effect.each([
    ["one pattern", '"`useEffect($effect, $dependencies)`"', "`useEffect($effect, $dependencies)`"],
    [
      "a list of patterns",
      '["`fetch($url)`", "language python\\n`requests.get($url)`"]',
      ["`fetch($url)`", "language python\n`requests.get($url)`"]
    ]
  ] as const)("is read as %s, and reads back as it was written", ([, written, expected]) =>
    Effect.gen(function* () {
      const parsed = yield* TraitFile.parse(`---\nname: a-trait\npattern: ${written}\npurpose: Why.\n---\n`)
      expect(parsed.pattern).toEqual(expected)
      const again = yield* TraitFile.parse(TraitFile.serialize(parsed))
      expect(again).toEqual(parsed)
    })
  )

  it.effect("is rejected when it is blank", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(TraitFile.parse('---\nname: a-trait\npattern: "  "\npurpose: Why.\n---\n'))
      expect(error.message).toContain('["pattern"]')
    })
  )

  it.effect(
    "lets a trait be asked only about the segments it matches inside, found for every trait of every file at once",
    () =>
      Effect.gen(function* () {
        const { layer, project, requests } = yield* workspace({
          files: { "a.ts": text, "b.ts": "const y = 1\n" },
          own: [branches, imports],
          answer
        })
        const { asked, engine } = yield* textEngine()
        const report = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
          Effect.provideService(TraitRun.PatternEngine, engine),
          Effect.provide(layer)
        )
        expect(checked(report)).toEqual([
          ["always-brace", 2],
          ["always-brace", 3],
          ["sorted-imports", 1]
        ])
        expect(report.files[1]?.checks).toEqual([])
        const engineAsked = yield* asked
        expect(engineAsked).toEqual([
          [
            { file: "a.ts", patterns: ["if (", "import "] },
            { file: "b.ts", patterns: ["if (", "import "] }
          ]
        ])
        // The segments of b.ts and the first of a.ts are not asked about braces.
        const made = yield* requests
        expect(Array.flatten(made).length).toBe(5)
      })
  )

  it.effect("is not used where it cannot be checked, or when there is no engine, so the trait is asked as before", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({ files: { "a.ts": text }, own: [branches, imports], answer })
      const { engine } = yield* textEngine(["if ("])
      const unchecked = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provideService(TraitRun.PatternEngine, engine),
        Effect.provide(layer)
      )
      expect(checked(unchecked)).toEqual([
        ["always-brace", 1],
        ["always-brace", 2],
        ["always-brace", 3],
        ["sorted-imports", 1]
      ])
      const noEngine = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(checked(noEngine).length).toBe(6)
    })
  )

  it.effect(
    "leaves a trait out of a file that lacks a word its pattern needs, without an engine, and gives the engine only the rest",
    () =>
      Effect.gen(function* () {
        const effects = trait({
          name: "effects-name-their-dependencies",
          subject: "React effects.",
          pattern: "`useEffect($effect, $dependencies)`",
          assertion: "Every dependency is named."
        })
        const files = { "a.ts": "useEffect(() => run(), [])\n", "b.ts": "const y = 1\n", "c.py": "useEffect = 1\n" }
        const { layer, project, requests } = yield* workspace({ files, own: [effects], answer })
        const noEngine = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provide(layer)
        )
        expect(Array.map(noEngine.files, ({ checks, file }) => [file, checks.length])).toEqual([
          ["a.ts", 1],
          ["b.ts", 0],
          ["c.py", 0]
        ])
        const made = yield* requests
        expect(Array.map(Array.flatten(made), ({ target }) => target)).toEqual([files["a.ts"]])
        const { asked, engine } = yield* textEngine()
        yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provideService(TraitRun.PatternEngine, engine),
          Effect.provide(layer)
        )
        const engineAsked = yield* asked
        expect(engineAsked).toEqual([[{ file: "a.ts", patterns: ["`useEffect($effect, $dependencies)`"] }]])
      })
  )

  it.effect("lets a trait with a prelude check the whole file once its pattern matches anywhere in it", () =>
    Effect.gen(function* () {
      const prelude = yield* S.decodeEffect(TraitPrelude)("list the callers of each export")
      const exported = trait({ ...branches, name: "used-exports", pattern: "export ", prelude })
      const { layer, project } = yield* workspace({
        files: { "a.ts": `${text}export const z = 1\n`, "b.ts": text },
        own: [exported],
        answer
      })
      const { engine } = yield* textEngine()
      const tasks = yield* Ref.make(0)
      const report = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provideService(TraitRun.PatternEngine, engine),
        Effect.provideService(Prelude.PreludeAgent, {
          carryOut: () =>
            Effect.as(
              Ref.update(tasks, (count) => count + 1),
              { found: "Two callers." }
            )
        }),
        Effect.provide(layer)
      )
      expect(Array.map(report.files, ({ checks, file }) => [file, checks.length])).toEqual([
        ["a.ts", 1],
        ["b.ts", 0]
      ])
      const carriedOut = yield* Ref.get(tasks)
      expect(carriedOut).toBe(1)
    })
  )
})
