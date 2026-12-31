import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"
import * as String from "effect/String"
import { countTokens } from "gpt-tokenizer/encoding/o200k_base"

import type { Input } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { SegmentationPolicy } from "../Segmentation/SegmentationPolicy.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { type Counter, TokenCounter } from "../Segmentation/TokenCounter.ts"

const collect = Effect.fnUntraced(function* (input: Input) {
  const service = yield* Segmenter
  return yield* Stream.runCollect(service.segment(input))
})

const characterCounter: Counter = {
  fits: (value, limit) => value.length <= limit,
  count: (value) => value.length
}

const assertRanges = ({
  parts,
  input,
  ranges
}: {
  readonly parts: ReadonlyArray<Segment.Segment>
  readonly input: Input
  readonly ranges: ReadonlyArray<readonly [number, number]>
}) => {
  for (const part of parts) {
    assert.strictEqual(part.input, input)
  }
  assert.deepEqual(
    Array.map(parts, (part) => {
      const location = Segment.location(part)
      assert.isDefined(location)
      return [location.start.line, location.end.line - (location.end.column === 1 ? 1 : 0)]
    }),
    ranges
  )
  assert.strictEqual(Array.join(Array.map(parts, Segment.content), ""), input.content)
}

layer(DefaultSegmenter.layer)("DefaultSegmenter", (it) => {
  it.effect("dispatches to replayable factories even for small files", () =>
    Effect.gen(function* () {
      for (const [factory, path, line] of [
        [DefaultSegmenter.markdown, "guide.md", "# Section"],
        [DefaultSegmenter.ini, "config.toml", "[section]"],
        [DefaultSegmenter.ini, "config.ini", "[section]"],
        [DefaultSegmenter.css, "style.css", ".rule {}"],
        [DefaultSegmenter.html, "index.html", "<section>"],
        [DefaultSegmenter.patch, "file.patch", "@@ -1 +1 @@"],
        [DefaultSegmenter.typescript, "example.ts", "work()"],
        [DefaultSegmenter.yaml, "values.yaml", "- item"]
      ] as const) {
        const input = { path, content: String.repeat(`${line}\n`, 3) }
        const stream = factory(input)
        const first = yield* stream.pipe(Stream.take(1), Stream.runCollect)
        const direct = yield* Stream.runCollect(stream)
        const dispatched = yield* collect(input).pipe(
          Effect.provideService(TokenCounter, Effect.succeed(characterCounter)),
          Effect.provideService(SegmentationPolicy, { maxTokens: line.length + 1, overlapTokens: 0 })
        )
        assertRanges({
          parts: direct,
          input,
          ranges: [
            [1, 1],
            [2, 2],
            [3, 3]
          ]
        })
        assert.deepEqual(first, [direct[0]])
        assert.deepEqual(direct, dispatched)
      }
    })
  )

  it.effect("keeps a file together up to the budget and cuts it at its own boundaries above it", () =>
    Effect.gen(function* () {
      const content = "---\nname: example\n---\nTrait.\n\n```diff\n-old\n+new\n```"
      for (const path of ["std.traits/example.md", "pkg/team.traits/example.md", "guide.md"]) {
        const input = { path, content }
        const parts = (maxTokens: number) =>
          collect(input).pipe(
            Effect.provideService(TokenCounter, Effect.succeed(characterCounter)),
            Effect.provideService(SegmentationPolicy, { maxTokens, overlapTokens: 0 })
          )
        const whole = yield* parts(content.length)
        assert.deepEqual(whole, [{ input }])
        const split = yield* parts(content.length - 1)
        assertRanges({
          parts: split,
          input,
          ranges: [
            [1, 5],
            [6, 9]
          ]
        })
      }
    })
  )

  it.effect("omits locations and offsets for whole files", () =>
    Effect.gen(function* () {
      for (const input of [
        { path: "empty.ts", content: "" },
        { path: "traits/example.md", content: "---\nname: example\n---\n# Example" },
        { path: "LICENSE", content: String.repeat("text\n", 200) },
        { path: "large.ts", content: `function large() {\n${String.repeat("  work()\n", 150)}}` }
      ]) {
        const parts = yield* collect(input)
        assert.deepEqual(parts, [{ input }])
        for (const part of parts) {
          assert.isUndefined(Segment.location(part))
        }
      }
    })
  )

  it.effect("skips binary inputs", () =>
    Effect.gen(function* () {
      for (const input of [
        { path: "file.PNG", content: "" },
        { path: "db.sqlite", content: "" },
        { path: "data", content: "a\0b" }
      ]) {
        const parts = yield* collect(input)
        assert.deepEqual(parts, [])
      }
    })
  )

  it.effect("distinguishes statements on the same line and attaches TSX documentation", () =>
    Effect.gen(function* () {
      const input = {
        path: "component.tsx",
        content: "work('🌲'); next() // trailing\r\n/** Example */\r\nexport const App = () => <div />\r\n"
      }
      const parts = yield* Stream.runCollect(DefaultSegmenter.typescript(input))
      assertRanges({
        parts,
        input,
        ranges: [
          [1, 1],
          [1, 1],
          [2, 3]
        ]
      })
      assert.deepEqual<unknown>(Array.map(parts, Segment.location), [
        { start: { line: 1, column: 1 }, end: { line: 1, column: 13 } },
        { start: { line: 1, column: 13 }, end: { line: 2, column: 1 } },
        { start: { line: 2, column: 1 }, end: { line: 4, column: 1 } }
      ])
      assert.deepEqual(Array.map(parts, Segment.content), [
        "work('🌲'); ",
        "next() // trailing\r\n",
        "/** Example */\r\nexport const App = () => <div />\r\n"
      ])
    })
  )

  it.effect("keeps Markdown frontmatter and fenced code intact", () =>
    Effect.gen(function* () {
      const input = {
        path: "guide.md",
        content: "---\ntitle: Intro\n---\n# Start\n\nBody\n\nNext\n~~~\n# inside\n\n~~~\n# End"
      }
      const parts = yield* Stream.runCollect(DefaultSegmenter.markdown(input))
      assertRanges({
        parts,
        input,
        ranges: [
          [1, 7],
          [8, 8],
          [9, 12],
          [13, 13]
        ]
      })
    })
  )

  it.effect("preserves JSON delimiters and YAML document markers", () =>
    Effect.gen(function* () {
      const json = { path: "config.json", content: '{"a":1,"b":2}' }
      const entries = yield* Stream.runCollect(DefaultSegmenter.yaml(json))
      assertRanges({
        parts: entries,
        input: json,
        ranges: [
          [1, 1],
          [1, 1]
        ]
      })
      assert.deepEqual(Array.map(entries, Segment.content), ['{"a":1,', '"b":2}'])
      const input = { path: "docs.yaml", content: String.repeat("---\r\nbody: |\r\n  text\r\n", 3) }
      const parts = yield* Stream.runCollect(DefaultSegmenter.yaml(input))
      assertRanges({
        parts,
        input,
        ranges: [
          [1, 3],
          [4, 6],
          [7, 9]
        ]
      })
    })
  )

  it.effect("splits at section markers in configuration, markup, styles and patches", () =>
    Effect.gen(function* () {
      for (const [path, marker] of [
        ["config.toml", "[table]"],
        [".editorconfig", "[*]"],
        [".gitmodules", '[submodule "example"]'],
        ["file.patch", "@@ -1 +1 @@"],
        ["style.css", ".example {"],
        ["index.html", "<section>"],
        ["image.svg", "<g>"],
        ["workflow.yml", "jobs:"],
        ["config.yaml", "packages:"]
      ] as const) {
        const first = "first:\n\n"
        const input = { path, content: `${first}${marker}` }
        const parts = yield* collect(input).pipe(
          Effect.provideService(TokenCounter, Effect.succeed(characterCounter)),
          Effect.provideService(SegmentationPolicy, {
            maxTokens: Math.max(first.length, marker.length),
            overlapTokens: 0
          })
        )
        assertRanges({
          parts,
          input,
          ranges: [
            [1, 2],
            [3, 3]
          ]
        })
      }
    })
  )

  it.effect("uses nested semantic boundaries before overlapping windows", () =>
    Effect.gen(function* () {
      for (const [factory, input] of [
        [
          DefaultSegmenter.typescript,
          { path: "example.ts", content: "function f() {\n  first()\n  second()\n  third()\n}" }
        ],
        [
          DefaultSegmenter.yaml,
          { path: "config.yaml", content: "jobs:\n  first: some value\n  second: some value\n  third: some value" }
        ]
      ] as const) {
        const parts = yield* Stream.runCollect(factory(input)).pipe(
          Effect.provideService(SegmentationPolicy, { maxTokens: 28, overlapTokens: 4 }),
          Effect.provideService(TokenCounter, Effect.succeed(characterCounter))
        )
        assert.strictEqual(parts.length, 3)
        assert.strictEqual(Array.join(Array.map(parts, Segment.content), ""), input.content)
      }
    })
  )

  it.effect("bounds single-line and malformed inputs with overlapping token windows", () =>
    Effect.gen(function* () {
      const defaults = yield* SegmentationPolicy
      for (const [path, prefix] of [
        ["file.ts", "const = "],
        ["broken.yaml", "key: ["],
        ["plain", ""]
      ] as const) {
        const input = { path, content: `${prefix}${String.repeat("🌲 hello ", 4400)}` }
        const parts = yield* collect(input)
        assert.isAbove(parts.length, 1)
        let end = 0
        for (const part of parts) {
          const { offsets } = part
          assert.isDefined(offsets)
          assert.isTrue(Segment.content(part).isWellFormed())
          assert.isAtMost(countTokens(Segment.content(part)), defaults.maxTokens)
          if (end === 0) {
            assert.strictEqual(offsets.start, 0)
          } else {
            assert.isBelow(offsets.start, end)
            assert.isAtMost(countTokens(String.slice(input.content, offsets.start, end)), defaults.overlapTokens)
          }
          assert.isAbove(offsets.end, end)
          end = offsets.end
        }
        assert.strictEqual(end, input.content.length)
      }
    })
  )
})
