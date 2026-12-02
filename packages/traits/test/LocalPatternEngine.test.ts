import { spawnSync } from "node:child_process"

import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, pipe, String } from "effect"
import { Digest } from "effect/crypto"
import { TestConsole } from "effect/testing"

import * as LocalPatternEngine from "../local/LocalPatternEngine.ts"
import { TraitCodePattern } from "../Trait/TraitPattern.ts"
import type * as TraitRun from "../TraitRun/TraitRun.ts"

// The real engine is only tried where grit is installed.
const installed = spawnSync("grit", ["--version"]).status === 0

const calls = TraitCodePattern.make("`fetch($url)`")
const effects = TraitCodePattern.make("`useEffect($effect, $dependencies)`")
const environment = TraitCodePattern.make("language python\n`os.getenv($name)`")
const broken = TraitCodePattern.make("or { `fetch(")
const unknown = TraitCodePattern.make("language klingon\n`fetch($url)`")

/** The engine, run from a temporary directory with the given command. */
const engine = (command: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const cwd = yield* fs.makeTempDirectoryScoped()
    return yield* LocalPatternEngine.make({ command, cwd })
  })

/** What each pattern matches in the text, as the text of each match. */
const matched = (text: string, found: TraitRun.PatternMatches) =>
  Array.map([...found], ([pattern, ranges]) => [
    pattern,
    Array.map(ranges, ({ end, start }) => pipe(text, String.slice(start, end)))
  ])

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))((it) => {
  it.effect.skipIf(!installed)(
    "finds every pattern in a file at once, in code and not in comments or strings, by the file's language",
    () =>
      Effect.gen(function* () {
        const { find } = yield* engine("grit")
        const script = "// fetch(a) in a comment\nconst é = 'fetch(b)'\nuseEffect(() => fetch(c), [])\n"
        const patterns = [calls, effects, environment]
        const inScript = yield* find({ file: "src/a.tsx", text: script, patterns })
        expect(matched(script, inScript)).toEqual([
          [environment, []],
          [calls, ["fetch(c)"]],
          [effects, ["useEffect(() => fetch(c), [])"]]
        ])
        const python = "import os\n# os.getenv('A')\nhome = os.getenv('HOME')\n"
        const inPython = yield* find({ file: "a.py", text: python, patterns })
        expect(matched(python, inPython)).toEqual([
          [calls, []],
          [effects, []],
          [environment, ["os.getenv('HOME')"]]
        ])
        const inNotes = yield* find({ file: "notes.md", text: "fetch(a)", patterns })
        expect(matched("fetch(a)", inNotes)).toEqual([
          [calls, []],
          [effects, []],
          [environment, []]
        ])
      })
  )

  it.effect.skipIf(!installed)("finds more patterns than grit is given at once", () =>
    Effect.gen(function* () {
      const { find } = yield* engine("grit")
      const names = Array.makeBy(10, (index) => `call${index}`)
      const text = Array.join(
        Array.map(names, (name) => `${name}(a)\n`),
        ""
      )
      const patterns = Array.map(names, (name) => TraitCodePattern.make(`\`${name}($argument)\``))
      const found = yield* find({ file: "a.ts", text, patterns })
      expect(matched(text, found)).toEqual(Array.map(names, (name, index) => [patterns[index], [`${name}(a)`]]))
    })
  )

  it.effect.skipIf(!installed)("leaves every pattern unchecked in a file grit cannot parse", () =>
    Effect.gen(function* () {
      const { find } = yield* engine("grit")
      // Class accessor fields are newer than grit's TypeScript grammar.
      const text = "class A { accessor x = 1 }\nfetch(a)\n"
      const unparsed = yield* find({ file: "a.ts", text, patterns: [calls] })
      expect(matched(text, unparsed)).toEqual([])
    })
  )

  it.effect.skipIf(!installed)(
    "leaves out a pattern that does not compile or names an unknown language, says so once, and finds the rest",
    () =>
      Effect.gen(function* () {
        const { find } = yield* engine("grit")
        const text = "fetch(a)\n"
        const patterns = [broken, unknown, calls]
        const first = yield* find({ file: "a.ts", text, patterns })
        expect(matched(text, first)).toEqual([[calls, ["fetch(a)"]]])
        const again = yield* find({ file: "b.ts", text, patterns })
        expect(matched(text, again)).toEqual([[calls, ["fetch(a)"]]])
        const logged = yield* TestConsole.logLines
        const warned = (why: string) =>
          Array.filter(logged, (line) => pipe(globalThis.String(line), String.includes(why))).length
        expect([warned("does not compile"), warned("names a language GritQL does not know")]).toEqual([1, 1])
      })
  )

  it.effect("leaves every pattern unchecked, and says so once, when grit cannot be run", () =>
    Effect.gen(function* () {
      const { find } = yield* engine("grit-that-is-not-installed")
      const text = "fetch(a)\n"
      const unchecked = yield* find({ file: "a.ts", text, patterns: [calls, environment] })
      expect(matched(text, unchecked)).toEqual([[environment, []]])
      yield* find({ file: "b.ts", text, patterns: [calls] })
      const logged = yield* TestConsole.logLines
      expect(
        Array.filter(logged, (line) => pipe(globalThis.String(line), String.includes("could not be run"))).length
      ).toBe(1)
    })
  )
})
