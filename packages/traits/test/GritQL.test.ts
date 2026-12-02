import { execFileSync } from "node:child_process"

import { NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, Function, Option, pipe, Ref, Schema as S, String } from "effect"
import { KeyValueStore } from "effect/persistence"

import * as LocalGritQL from "../local/LocalGritQL.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { examplesOf, readsFile, TraitGritQL } from "../Trait/TraitGritQL.ts"
import * as GritQL from "../TraitRun/GritQL.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { answer, braces, half, name, trait, workspace } from "./_memoryWorkspace.ts"

/** An engine that takes a pattern to be text to find on a line, optionally followed by => and what to rewrite the line's match to, and records the files it is handed each time. */
const fakeEngine = Effect.gen(function* () {
  const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([])
  const engine: GritQL.GritQLEngineService = {
    find: (pattern, files) =>
      Effect.gen(function* () {
        yield* Ref.update(calls, Array.append(Array.map(files, ({ path }) => path)))
        const [needle, fix] = String.split(pattern, " => ")
        return Array.map(files, ({ text }) =>
          Array.flatMap(String.split(text, "\n"), (line, index) =>
            pipe(line, String.includes(needle))
              ? [{ lines: { start: index + 1, end: index + 1 }, ...(fix === undefined ? {} : { fix }) }]
              : []
          )
        )
      })
  }
  return { engine, calls: Ref.get(calls) }
})

const examples = "```ts violation\ndebugger\n```\n\n```ts compliant\nconst a = 1\n```"

const noDebugger = trait({
  name: "no-debugger",
  match: "**/*.ts",
  assertion: "No debugger statements.",
  check: "debugger => ",
  body: examples
})

describe("GritQL checks", () => {
  it.effect(
    "reports each match as a violation with its lines and fix, and asks the model nothing about the trait",
    () =>
      Effect.gen(function* () {
        const { calls, engine } = yield* fakeEngine
        const { layer, project, requests } = yield* workspace({
          files: { "a.ts": "const a = 1\ndebugger\n", "b.ts": "const b = 2\n", "c.md": "debugger" },
          own: [noDebugger],
          answer
        })
        const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provide(layer),
          Effect.provideService(GritQL.GritQLEngine, engine)
        )
        expect(report.traits).toEqual([name("no-debugger")])
        expect(report.files).toEqual([
          {
            file: "a.ts",
            checks: [{ trait: name("no-debugger"), lines: { start: 2, end: 2 }, verdict: "Violated", fix: "" }]
          },
          { file: "b.ts", checks: [{ trait: name("no-debugger"), verdict: "Holds" }] },
          // The trait's match patterns leave the Markdown file out.
          { file: "c.md", checks: [] }
        ])
        expect(report.usage).toEqual(TraitRun.noUsage)
        const made = yield* requests
        expect(made).toEqual([])
        const handed = yield* calls
        // The examples are checked together, then the files ahead of the run together, and each file then recalls what was found.
        expect(handed).toEqual([
          ["example-1.ts", "example-2.ts"],
          ["a.ts", "b.ts"]
        ])
        const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
        expect(TraitRun.format(encoded)).toContain("a.ts\n  violated      no-debugger, line 2 (GritQL), fix: ")
      })
  )

  it.effect("puts traits without a check to the model as before, alongside one with a check", () =>
    Effect.gen(function* () {
      const { engine } = yield* fakeEngine
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) y() // BAD" },
        own: [braces, noDebugger],
        answer
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer),
        Effect.provideService(GritQL.GritQLEngine, engine)
      )
      expect(Array.map(report.files[0]?.checks ?? [], ({ trait, verdict }) => [trait.name, verdict])).toEqual([
        ["always-brace", "Violated"],
        ["no-debugger", "Holds"]
      ])
      const made = yield* requests
      expect(Array.map(Array.flatten(made), ({ assertion }) => assertion)).not.toContain("No debugger statements.")
    })
  )

  it.effect.each([
    ["no engine is available", undefined, examples, "No GritQL engine is available."],
    [
      "it shows no example of a violation",
      "engine",
      "```ts compliant\nconst a = 1\n```",
      "shows no example of a violation"
    ],
    [
      "it matches compliant code",
      "engine",
      "```ts violation\ndebugger\n```\n\n```ts compliant\n// debugger\n```",
      "the 2nd example, of compliant code, is matched"
    ]
  ] as const)("leaves a trait not assessed, never held, when %s", ([, withEngine, body, reason]) =>
    Effect.gen(function* () {
      const { engine } = yield* fakeEngine
      const { layer, project } = yield* workspace({
        files: { "a.ts": "const a = 1\n" },
        own: [trait({ name: "no-debugger", assertion: "No debugger.", check: "debugger", body })],
        answer
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer),
        withEngine === undefined ? Function.identity : Effect.provideService(GritQL.GritQLEngine, engine)
      )
      const [check] = report.files[0]?.checks ?? []
      expect(check?.verdict).toBe("NotAssessed")
      expect(check?.holds?._tag === "Unanswered" ? check.holds.description : "").toContain(reason)
    })
  )

  it.effect("recalls what was found in the same text, so a later run hands the engine only what changed", () =>
    Effect.gen(function* () {
      const { calls, engine } = yield* fakeEngine
      const files: Record<string, string> = { "a.ts": "let a\ndebugger\n", "b.ts": "const b = 2\n" }
      const { layer, project } = yield* workspace({ files, own: [noDebugger], answer })
      const cache = yield* GritQL.foundCacheOf.pipe(Effect.provide(KeyValueStore.layerMemory))
      const run = TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer),
        Effect.provideService(GritQL.GritQLEngine, engine),
        Effect.provideService(GritQL.FoundCache, cache)
      )
      yield* run
      files["b.ts"] = "let a\ndebugger\n"
      const second = yield* run
      expect(Array.map(second.files, ({ checks }) => Array.map(checks, ({ verdict }) => verdict))).toEqual([
        ["Violated"],
        ["Violated"]
      ])
      const handed = yield* calls
      // b.ts now holds the text a.ts held, which the engine has already been handed.
      expect(handed).toEqual([
        ["example-1.ts", "example-2.ts"],
        ["a.ts", "b.ts"]
      ])
    })
  )
})

describe("TraitGritQL", () => {
  it("reads examples from code blocks marked violation or compliant, and leaves other code blocks alone", () => {
    expect(
      examplesOf(
        "Some context.\n\n```diff\n-a\n+b\n```\n\n```tsx violation\n<a />\n```\n\n```python compliant\nx = 1\n```"
      )
    ).toEqual([
      { violation: true, extension: "tsx", code: "<a />\n" },
      { violation: false, extension: "py", code: "x = 1\n" }
    ])
  })

  it("checks only the files the engine reads as the pattern's language", () => {
    const python = readsFile(TraitGritQL.make("language python\n`print($x)`"))
    const scripts = readsFile(TraitGritQL.make("`debugger`"))
    expect([python("a.py"), python("a.ts"), scripts("a.tsx"), scripts("a.py")]).toEqual([true, false, true, false])
  })

  it.effect("is read from a trait file's frontmatter as check", () =>
    Effect.gen(function* () {
      const parsed = yield* TraitFile.parse('---\nname: a-trait\ncheck: "`debugger`"\npurpose: Why.\n---\n')
      expect(parsed.check).toBe("`debugger`")
    })
  )
})

const hasGrit = Option.isSome(Option.liftThrowable(() => execFileSync("grit", ["--version"], { stdio: "ignore" }))())

describe.skipIf(!hasGrit)("the grit command", () => {
  it.effect("finds each match with its lines and the fix it rewrites to, in the files' own order", () =>
    Effect.gen(function* () {
      const engine = yield* LocalGritQL.make
      const found = yield* engine.find(TraitGritQL.make("`console.log($x)` => `logger.info($x)`"), [
        { path: "src/a.ts", text: "const a = 1\nconsole.log(a)\n" },
        { path: "src/b.ts", text: "const b = 2\n" },
        { path: "src/c.tsx", text: "console.log(1)\nconsole.log(2)\n" }
      ])
      expect(found).toEqual([
        [{ lines: { start: 2, end: 2 }, fix: "logger.info(a)" }],
        [],
        [
          { lines: { start: 1, end: 1 }, fix: "logger.info(1)" },
          { lines: { start: 2, end: 2 }, fix: "logger.info(2)" }
        ]
      ])
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("fails with what grit says about a pattern it cannot compile", () =>
    Effect.gen(function* () {
      const engine = yield* LocalGritQL.make
      const error = yield* Effect.flip(
        engine.find(TraitGritQL.make("this is (( not GritQL"), [{ path: "a.ts", text: "const a = 1\n" }])
      )
      expect(error.message).toContain("Pattern syntax error")
    }).pipe(Effect.provide(NodeServices.layer))
  )
})
