import { spawnSync } from "node:child_process"

import { NodeServices } from "@effect/platform-node"
import { describe, expect, it, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer } from "effect"
import { Digest } from "effect/crypto"

import * as LocalPatternEngine from "../local/LocalPatternEngine.ts"
import { TraitCodePattern } from "../Trait/TraitPattern.ts"
import { neededBy, screen, wordsOf } from "../TraitRun/PatternScreen.ts"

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

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))((it) => {
  it.effect.skipIf(!installed)("never rules out a pattern in a file where grit finds it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const cwd = yield* fs.makeTempDirectoryScoped()
      const command = yield* LocalPatternEngine.resolveCommand
      const { find } = yield* LocalPatternEngine.make({ command, cwd })
      const files = Array.map(corpus, (text, index) => ({ file: `src/${index}.tsx`, text, patterns }))
      const found = yield* find(files)
      const ruledOut = screen(patterns)
      const missed = Array.flatMap(Array.zip(files, found), ([search, matches]) =>
        Array.flatMap([...matches], ([one, ranges]) =>
          Array.isReadonlyArrayNonEmpty(ranges) && ruledOut(search.file, search.text).has(one)
            ? [[search.file, one]]
            : []
        )
      )
      expect(missed).toEqual([])
      // grit finds every pattern somewhere, so the check above covers each of them.
      const somewhere = Array.filter(patterns, (one) =>
        Array.some(found, (matches) => {
          const ranges = matches.get(one)
          return ranges !== undefined && Array.isReadonlyArrayNonEmpty(ranges)
        })
      )
      expect(somewhere).toEqual(patterns)
    })
  )

  it("reads every word of a text, lowercased", () => {
    expect([...wordsOf("const $value = Foo_bar2(x)")]).toEqual(["const", "value", "foo_bar2", "x"])
  })
})
