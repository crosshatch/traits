import { spawnSync } from "node:child_process"

import { NodeServices } from "@effect/platform-node"
import { expect, it, layer } from "@effect/vitest"
import { Array, Duration, Effect, FileSystem, Layer, pipe, String } from "effect"
import { Digest } from "effect/crypto"
import { TestConsole } from "effect/testing"

import * as LocalPatternEngine from "../local/LocalPatternEngine.ts"
import { TraitCodePattern } from "../Trait/TraitPattern.ts"
import type * as TraitRun from "../TraitRun/TraitRun.ts"
import { runProcess } from "../util/process/runProcess.ts"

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

/** The grit command the engine runs where grit is installed. */
const command = LocalPatternEngine.resolveCommand

/** What each pattern matches in the text, as the text of each match. */
const matched = (text: string, found: TraitRun.PatternMatches | undefined) =>
  Array.map(found === undefined ? [] : [...found], ([pattern, ranges]) => [
    pattern,
    Array.map(ranges, ({ end, start }) => pipe(text, String.slice(start, end)))
  ])

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))((it) => {
  it.effect.skipIf(!installed)("finds the native grit program behind the npm script", () =>
    Effect.gen(function* () {
      const resolved = yield* command
      expect(spawnSync(resolved, ["--version"]).status).toBe(0)
    })
  )

  it.effect.skipIf(!installed)(
    "finds every pattern in many files at once, in code and not in comments or strings, by each file's language",
    () =>
      Effect.gen(function* () {
        const resolved = yield* command
        const { find } = yield* engine(resolved)
        const script = "// fetch(a) in a comment\nconst é = 'fetch(b)'\nuseEffect(() => fetch(c), [])\n"
        const python = "import os\n# os.getenv('A')\nhome = os.getenv('HOME')\n"
        const patterns = [calls, effects, environment]
        const [inScript, inPython, inNotes, inOther] = yield* find([
          { file: "src/a.tsx", text: script, patterns },
          { file: "a.py", text: python, patterns },
          { file: "notes.md", text: "fetch(a)", patterns },
          // Another file of the same name, elsewhere, is searched as a file of its own.
          { file: "lib/a.tsx", text: "fetch(d)\n", patterns: [calls] }
        ])
        expect(matched(script, inScript)).toEqual([
          [calls, ["fetch(c)"]],
          [effects, ["useEffect(() => fetch(c), [])"]],
          [environment, []]
        ])
        expect(matched(python, inPython)).toEqual([
          [calls, []],
          [effects, []],
          [environment, ["os.getenv('HOME')"]]
        ])
        expect(matched("fetch(a)", inNotes)).toEqual([
          [calls, []],
          [effects, []],
          [environment, []]
        ])
        expect(matched("fetch(d)\n", inOther)).toEqual([[calls, ["fetch(d)"]]])
      })
  )

  it.effect.skipIf(!installed)("leaves a pattern unchecked only in the file grit cannot parse", () =>
    Effect.gen(function* () {
      const resolved = yield* command
      const { find } = yield* engine(resolved)
      // Class accessor fields are newer than grit's TypeScript grammar.
      const unparsable = "class A { accessor x = 1 }\nfetch(a)\n"
      const [unparsed, parsed] = yield* find([
        { file: "a.ts", text: unparsable, patterns: [calls] },
        { file: "b.ts", text: "fetch(b)\n", patterns: [calls] }
      ])
      expect(matched(unparsable, unparsed)).toEqual([])
      expect(matched("fetch(b)\n", parsed)).toEqual([[calls, ["fetch(b)"]]])
    })
  )

  it.effect.skipIf(!installed)(
    "leaves out a pattern that does not compile or names an unknown language, says so once, and finds the rest",
    () =>
      Effect.gen(function* () {
        const resolved = yield* command
        const { find } = yield* engine(resolved)
        const text = "fetch(a)\n"
        const patterns = [broken, unknown, calls]
        const [first] = yield* find([{ file: "a.ts", text, patterns }])
        expect(matched(text, first)).toEqual([[calls, ["fetch(a)"]]])
        const [again] = yield* find([{ file: "b.ts", text: "fetch(a);\n", patterns }])
        expect(matched("fetch(a);\n", again)).toEqual([[calls, ["fetch(a)"]]])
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
      const [unchecked] = yield* find([{ file: "a.ts", text, patterns: [calls, environment] }])
      expect(matched(text, unchecked)).toEqual([[environment, []]])
      yield* find([{ file: "b.ts", text, patterns: [calls] }])
      const logged = yield* TestConsole.logLines
      expect(
        Array.filter(logged, (line) => pipe(globalThis.String(line), String.includes("could not be run"))).length
      ).toBe(1)
    })
  )
})

/** How a command ends when watchCpu watches it with these limits, which are small so the test is quick. */
const stoppedBy = (script: string, limits: { readonly cpu: number; readonly stuckAfter: number }) =>
  runProcess({
    command: "sh",
    args: ["-c", script],
    cwd: ".",
    watch: LocalPatternEngine.watchCpu({
      limit: Duration.millis(limits.cpu),
      stuckAfter: Duration.millis(limits.stuckAfter),
      every: Duration.millis(100),
      cwd: "."
    })
  }).pipe(
    Effect.flip,
    Effect.map(({ reason }) => reason),
    Effect.provide(NodeServices.layer)
  )

it.live("stops a process that uses more than its CPU time, however long it waits for a core", () =>
  Effect.gen(function* () {
    const reason = yield* stoppedBy("while :; do :; done", { cpu: 200, stuckAfter: 60_000 })
    expect(reason).toContain("of CPU time")
  })
)

it.live("stops a process that uses no CPU time for a while", () =>
  Effect.gen(function* () {
    const reason = yield* stoppedBy("sleep 60", { cpu: 60_000, stuckAfter: 500 })
    expect(reason).toContain("no CPU time")
  })
)
