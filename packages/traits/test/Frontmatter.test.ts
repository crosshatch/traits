import { describe, expect, it } from "@effect/vitest"
import { Effect, pipe, Schema as S, String } from "effect"

import * as Frontmatter from "../util/Frontmatter.ts"

const Note = S.Struct({ title: S.String, tags: S.Array(S.String).pipe(S.optionalKey) })
const parseNote = (input: { readonly text: string; readonly path: string }) => Frontmatter.parse(Note)(input)
const parseAnything = (input: { readonly text: string; readonly path: string }) => Frontmatter.parse(S.Unknown)(input)

/** Text whose frontmatter nests lists this many levels deep around one value. */
const deep = (depth: number) =>
  `---\nvalue: ${pipe("[", String.repeat(depth))}1${pipe("]", String.repeat(depth))}\n---\n`

describe("frontmatter", () => {
  it.effect("splits text into its frontmatter and the trimmed body after it, and writes both back", () =>
    Effect.gen(function* () {
      const text = "---\ntitle: Notes\ntags:\n  - a\n  - b\n---\nAn example.\n\n---\n\nAfter a rule."
      const parsed = yield* parseNote({ text: `${text}\n`, path: "note.md" })

      // A --- line after the frontmatter has closed belongs to the body.
      expect(parsed).toStrictEqual({
        frontmatter: { title: "Notes", tags: ["a", "b"] },
        body: "An example.\n\n---\n\nAfter a rule."
      })

      const serialized = yield* Frontmatter.serialize(Note)(parsed)

      expect(serialized).toBe(text)
    })
  )

  it.effect("reads frontmatter with CRLF line ends, and with no body", () =>
    Effect.gen(function* () {
      const crlf = yield* parseNote({ text: "---\r\ntitle: Notes\r\n---\r\n", path: "crlf.md" })
      const bare = yield* parseNote({ text: "---\ntitle: Notes\n---", path: "bare.md" })

      expect([crlf, bare]).toStrictEqual([
        { frontmatter: { title: "Notes" }, body: "" },
        { frontmatter: { title: "Notes" }, body: "" }
      ])
    })
  )

  it.effect(
    "writes frontmatter in its schema's key order, leaving out keys without a value, with text over lines as literal blocks",
    () =>
      Effect.gen(function* () {
        const written = yield* Frontmatter.serialize(
          S.Struct({ b: S.String, a: S.String, c: S.String.pipe(S.optionalKey) })
        )({
          frontmatter: { a: "First.\n\nSecond.", b: "One line." },
          body: "Text"
        })

        expect(written).toBe("---\nb: One line.\na: |-\n  First.\n\n  Second.\n---\nText")
      })
  )

  it.effect("encodes frontmatter as the schema says, and refuses keys the schema does not have", () =>
    Effect.gen(function* () {
      const Counted = S.Struct({ count: S.FiniteFromString })
      const text = yield* Frontmatter.serialize(Counted)({ frontmatter: { count: 2 } })

      expect(text).toBe('---\ncount: "2"\n---\n')

      const parsed = yield* Frontmatter.parse(Counted)({ text, path: "counted.md" })

      expect(parsed.frontmatter).toStrictEqual({ count: 2 })

      // Through a variable, so the type allows the key the schema lacks.
      const withScope = { title: "Notes", scope: "file" }
      const excess: typeof Note.Type = withScope
      const error = yield* Effect.flip(Frontmatter.serialize(Note)({ frontmatter: excess }))

      expect(error._tag).toBe("SchemaError")
    })
  )

  it.effect.each([
    ["has no frontmatter", "title: Notes\n", "MissingFrontmatterError"],
    ["never closes its frontmatter", "---\ntitle: Notes\n", "UnterminatedFrontmatterError"],
    ["holds frontmatter that is not YAML", "---\ntitle: [\n---\n", "InvalidYamlError"],
    ["holds frontmatter that is a list", "---\n- title: Notes\n---\n", "SchemaError"],
    ["holds a key the schema does not", "---\ntitle: Notes\nscope: file\n---\n", "SchemaError"]
  ] as const)("reports text that %s", ([, text, tag]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(parseNote({ text, path: "note.md" }))

      expect(error._tag).toBe(tag)
    })
  )

  it.effect("reports where in the file invalid YAML is, and which file", () =>
    Effect.gen(function* () {
      // The duplicate key is the YAML's second line, and the file's third, after the opening ---.
      const error = yield* Effect.flip(parseNote({ text: "---\ntitle: Notes\ntitle: Again\n---\n", path: "note.md" }))
      const where = error._tag === "InvalidYamlError" && { path: error.path, line: error.line, column: error.column }

      expect([where, error.message]).toStrictEqual([
        { path: "note.md", line: 3, column: 1 },
        "Invalid YAML frontmatter"
      ])
    })
  )

  // Text is not trusted, so frontmatter nested deep enough to exhaust the stack must be read or reported, not stop the process.
  it.effect.each([20, 700, 5_000])(
    "reads or reports frontmatter nested %i levels deep, rather than crashing",
    (depth) =>
      Effect.gen(function* () {
        const result = yield* Effect.result(parseAnything({ text: deep(depth), path: "deep.md" }))

        expect(["Success", "Failure"]).toContain(result._tag)
      })
  )
})
