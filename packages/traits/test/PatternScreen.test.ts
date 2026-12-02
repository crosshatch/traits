import { spawnSync } from "node:child_process"

import { NodeServices } from "@effect/platform-node"
import { describe, expect, it, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, pipe, Schema as S, String } from "effect"

import * as LocalPatternEngine from "../local/LocalPatternEngine.ts"
import { TraitCodePattern } from "../Trait/TraitPattern.ts"
import { neededBy, screen, wordsOf } from "../TraitRun/PatternScreen.ts"
import { runProcess } from "../util/process/runProcess.ts"

const installed = spawnSync("grit", ["--version"]).status === 0

const pattern = (written: string) => TraitCodePattern.make(written)

describe("the words a pattern needs", () => {
  it.each([
    ["a snippet needs its longest word", "`useEffect($effect, $dependencies)`", [["useeffect"]]],
    ["a word joined to a metavariable is not one", "`$x.total`", [["total"]]],
    ["a list needs one word of each", "or { `fetch($url)`, `<Avatar $_ />` }", [["fetch", "avatar"]]],
    [
      "every part that must match needs its own",
      "`$form.submit($_)` where { $form <: contains `useForm` }",
      [["submit"], ["useform"]]
    ],
    ["a syntax node needs what its fields do", "function_declaration(name=`Widget`)", [["widget"]]],
    ["a pattern for another language is read past its first line", "language python\n`os.getenv($name)`", [["getenv"]]],
    ["a snippet of keywords and metavariables needs nothing", "`const $x = $y`", []],
    ["a list with one part that needs nothing needs nothing", "or { `fetch($url)`, jsx_element() }", []],
    ["a regular expression needs nothing", '$name where { $name <: r"use[A-Z].*" }', []],
    ["a negation needs nothing", "not `fetch($url)`", []],
    ["what the file's name matches needs nothing", '`fetch($url)` where { $filename <: r"api" }', [["fetch"]]],
    ["a pattern not read here needs nothing", "pattern helper() { `fetch($url)` }\nhelper()", []],
    ["a pattern that is not GritQL needs nothing", "if (", []]
  ])("%s", (_, written, needed) => {
    expect(neededBy(pattern(written))).toEqual(needed)
  })

  it("rules out a pattern only in a file of its language that lacks a word it needs, or in a file in no language", () => {
    const calls = pattern("`fetch($url)`")
    const environment = pattern("language python\n`os.getenv($name)`")
    const unknown = pattern("language klingon\n`fetch($url)`")
    const ruledOut = screen([calls, environment, unknown])
    // A word in a comment is still a word, so the pattern is kept for the engine to tell.
    expect([...ruledOut("a.ts", "// fetch later\n")]).toEqual([environment])
    expect([...ruledOut("a.ts", "const x = 1\n")]).toEqual([calls, environment])
    expect([...ruledOut("a.py", "os.getenv('A')\n")]).toEqual([calls])
    expect([...ruledOut("notes.txt", "fetch(a)\n")]).toEqual([calls, environment])
  })
})

/** Code the patterns are looked for in, with what each of them matches. */
const corpus = [
  "import { useEffect } from 'react'\nuseEffect(() => fetch(url), [url])\n",
  "export function Widget() { return <Avatar size={2} /> }\n",
  "const total = order.total + 1 // fetch nothing\n",
  "useForm(schema).submit(values)\n",
  "function useThing() {}\nconst x = `fetch(${a})`\n",
  "class Panel { render() { return <div className='x'>{this.props.total}</div> } }\n"
]

const patterns = Array.map(
  [
    "`fetch($url)`",
    "`useEffect($effect, $dependencies)`",
    "`$x.total`",
    "or { `fetch($url)`, `<Avatar $_ />` }",
    "`$form.submit($_)` where { $form <: contains `useForm` }",
    "function_declaration(name=`Widget`)",
    "or { `fetch($url)`, jsx_element() }",
    'function_declaration(name=$name) where { $name <: r"use[A-Z].*" }',
    "jsx_attribute(name=`className`)"
  ],
  (written) => pattern(written)
)

/** One line of what grit apply --jsonl prints for a file it matches, with the code each named pattern matched. */
const Matched = S.fromJsonString(
  S.Struct({
    __typename: S.Literal("Match"),
    sourceFile: S.String,
    variables: S.Array(S.Struct({ name: S.String, ranges: S.Array(S.Unknown) }))
  })
)

/** The name a pattern's matches are found under, in the one program that finds them all. */
const nameOf = (index: number) => `traits_pattern_${index}`

layer(NodeServices.layer)((it) => {
  // One grit process finds every pattern in every file, each under its own name, so the test does not depend on how fast a busy machine runs many processes.
  it.effect.skipIf(!installed)("never rules out a pattern in a file where grit finds it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const files = Array.map(corpus, (text, index) => ({ file: `${index}.tsx`, text }))
      yield* Effect.forEach(files, ({ file, text }) => fs.writeFileString(path.join(directory, file), text), {
        concurrency: 1,
        discard: true
      })
      const program = Array.join(
        [
          ...Array.map(patterns, (one, index) => `pattern ${nameOf(index)}() {\n${one}\n}`),
          `any { ${Array.join(
            Array.map(patterns, (_, index) => `${nameOf(index)}() as $${nameOf(index)}`),
            ", "
          )} }`
        ],
        "\n"
      )
      const { stdout } = yield* runProcess({
        command: yield* LocalPatternEngine.resolveCommand,
        args: ["apply", program, ...Array.map(files, ({ file }) => file), "--dry-run", "--jsonl"],
        cwd: directory,
        env: { GRIT_TELEMETRY_DISABLED: "true" }
      })
      const found = pipe(
        stdout,
        String.split("\n"),
        Array.map((line) => S.decodeOption(Matched)(line)),
        Array.getSomes,
        Array.flatMap(({ sourceFile, variables }) =>
          Array.flatMap(patterns, (one, index): ReadonlyArray<readonly [string, TraitCodePattern]> =>
            Array.some(variables, ({ name, ranges }) => name === `$${nameOf(index)}` && ranges.length > 0)
              ? [[sourceFile, one]]
              : []
          )
        )
      )
      const ruledOut = screen(patterns)
      const missed = Array.filter(found, ([file, one]) =>
        Array.some(files, (search) => search.file === file && ruledOut(search.file, search.text).has(one))
      )
      expect(missed).toEqual([])
      // grit finds every pattern somewhere, so the check above covers each of them.
      expect(Array.filter(patterns, (one) => Array.some(found, ([, matched]) => matched === one))).toEqual(patterns)
    })
  )

  it("reads every word of a text, lowercased", () => {
    expect([...wordsOf("const $value = Foo_bar2(x)")]).toEqual(["const", "value", "foo_bar2", "x"])
  })
})
