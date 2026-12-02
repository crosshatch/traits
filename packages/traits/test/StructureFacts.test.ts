import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, pipe, Schema as S, String } from "effect"
import { Digest } from "effect/crypto"

import * as Estimate from "../Estimate/Estimate.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { TraitPreludeStep } from "../Trait/TraitPrelude.ts"
import * as StructureFacts from "../TraitRun/StructureFacts.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { answer, half, name, trait, workspace } from "./_memoryWorkspace.ts"

/** The facts of a file kept whole. */
const factsOf = (file: string, text: string) =>
  StructureFacts.describe({ path: file, text, ranges: [{ start: 0, end: text.length }] }).whole

describe("structure facts", () => {
  it.each([
    ["a TypeScript module", "src/a.ts", "export const a = 1\n", ["code", "typescript"], ["react", "test"]],
    [
      "a component file",
      "src/Card.tsx",
      "export function Card() {\n  return <div />\n}\n",
      ["react", "react-component"],
      ["test"]
    ],
    [
      "a hook",
      "src/useThing.ts",
      'import { useState } from "react"\nexport const useThing = () => useState(0)\n',
      ["react", "react-hook"],
      ["react-component"]
    ],
    [
      "a route handler",
      "app/api/items/route.ts",
      "export async function GET() {\n  return Response.json([])\n}\n",
      ["route-handler"],
      ["react"]
    ],
    [
      "a test",
      "src/a.test.ts",
      'import { it } from "vitest"\nit("works", () => {})\n',
      ["test", "vitest"],
      ["migration"]
    ],
    [
      "a schema",
      "src/schema.ts",
      'import { z } from "zod"\nexport const Item = z.object({})\n',
      ["zod", "schema"],
      ["orm-model"]
    ],
    ["a table", "src/db.ts", 'export const items = pgTable("items", {})\n', ["orm-model"], ["schema"]],
    [
      "Python models",
      "pkg/models.py",
      "from sqlalchemy.orm import Mapped\nclass Item(Base):\n    __tablename__ = 'items'\n",
      ["python", "sqlalchemy", "orm-model"],
      ["typescript", "test"]
    ],
    [
      "a Python route",
      "pkg/routes.py",
      "from fastapi import APIRouter\nrouter = APIRouter()\n@router.get('/items')\ndef items(): ...\n",
      ["fastapi", "route-handler"],
      ["orm-model"]
    ],
    [
      "a Python test",
      "tests/test_items.py",
      "import pytest\ndef test_items(): ...\n",
      ["test", "pytest"],
      ["migration"]
    ],
    [
      "a migration",
      "db/migrations/0001_init.py",
      "from alembic import op\ndef upgrade(): ...\n",
      ["migration", "alembic"],
      ["test"]
    ],
    [
      "a Pydantic model",
      "pkg/api.py",
      "from pydantic import BaseModel\nclass Item(BaseModel):\n    id: int\n",
      ["pydantic", "schema"],
      ["orm-model"]
    ],
    ["a script", "scripts/fix.py", "import argparse\nif __name__ == '__main__': ...\n", ["script"], ["test"]],
    ["documentation", "docs/guide.md", "# Guide\n", ["docs", "markdown"], ["code"]],
    ["configuration", "app/package.json", "{}\n", ["config", "json"], ["code"]],
    ["styles", "src/app.css", "a { color: red }\n", ["styles"], ["code"]]
  ] as const)("finds what %s is", (_, file, text, present, absent) => {
    const facts = factsOf(file, text)
    expect(Array.filter(present, (tag) => !facts.has(tag))).toEqual([])
    expect(Array.filter(absent, (tag) => facts.has(tag))).toEqual([])
    expect(facts.has("any")).toBe(true)
  })

  it("gives each segment the file's facts and the kinds of code in that segment alone", () => {
    const imports = 'import { useState } from "react"\n'
    const component = "export function Card() {\n  return <div />\n}\n"
    const type = "export interface Props { readonly id: string }\n"
    const text = `${imports}${component}${type}`
    const { segments } = StructureFacts.describe({
      path: "src/Card.tsx",
      text,
      ranges: [
        { start: 0, end: imports.length },
        { start: imports.length, end: imports.length + component.length },
        { start: imports.length + component.length, end: text.length }
      ]
    })
    expect(
      Array.map(segments, (facts) => [
        facts.has("imports"),
        facts.has("react-component"),
        facts.has("type-definitions")
      ])
    ).toEqual([
      [true, false, false],
      [false, true, false],
      [false, false, true]
    ])
    expect(Array.every(segments, (facts) => facts.has("react"))).toBe(true)
  })

  it.effect("remembers the facts of a file by its path, text and ranges", () =>
    Effect.gen(function* () {
      const find = yield* StructureFacts.remembering
      const ranges = [{ start: 0, end: 5 }]
      const first = yield* find({ path: "a.ts", text: "a = 1", ranges })
      const again = yield* find({ path: "a.ts", text: "a = 1", ranges })
      const moved = yield* find({ path: "b.ts", text: "a = 1", ranges })
      const changed = yield* find({ path: "a.ts", text: "a = 2", ranges })
      expect(again).toBe(first)
      expect(moved).not.toBe(first)
      expect(changed).not.toBe(first)
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )
})

describe("a trait's concerns", () => {
  const fileWith = (concerns: string) => `---\nname: a-trait\nconcerns: ${concerns}\npurpose: Why.\n---\n`

  it.effect("are read as one fact or a list, and rejected when a fact is not known", () =>
    Effect.gen(function* () {
      const one = yield* TraitFile.parse(fileWith("test"))
      expect(one.concerns).toBe("test")
      const listed = yield* TraitFile.parse(fileWith("[react-component, react-hook]"))
      expect(listed.concerns).toEqual(["react-component", "react-hook"])
      const again = yield* TraitFile.parse(TraitFile.serialize(listed))
      expect(again).toEqual(listed)
      const error = yield* Effect.flip(TraitFile.parse(fileWith("[frontend]")))
      expect(error.message).toContain('["concerns"]')
    })
  )

  it.effect("leave out segments with none of the facts, asking nothing about them, and count them", () =>
    Effect.gen(function* () {
      const components = trait({
        name: "small-components",
        subject: "TypeScript components.",
        assertion: "Each component is small.",
        concerns: "react-component"
      })
      const tests = trait({
        name: "named-tests",
        subject: "TypeScript tests.",
        assertion: "Tests are named.",
        concerns: ["test"]
      })
      const everywhere = trait({ name: "no-secrets", subject: "TypeScript code.", assertion: "No secrets." })
      const { layer, project, requests } = yield* workspace({
        files: {
          "src/Card.tsx": "export function Card() {\n  return <div />\n}\n",
          "src/sum.ts": "export const sum = (a: number, b: number) => a + b\n",
          "README.md": "# Title\n"
        },
        own: [components, tests, everywhere],
        answer
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(
        Array.map(report.files, ({ checks, file }) => [file, Array.map(checks, ({ trait }) => trait.name)])
      ).toEqual([
        ["src/Card.tsx", ["small-components", "no-secrets"]],
        ["src/sum.ts", ["no-secrets"]],
        ["README.md", ["no-secrets"]]
      ])
      expect(report.usage.outsideConcerns).toBe(5)
      const asked = yield* requests
      const subjects = Array.flatMap(Array.flatten(asked), ({ subject, target }) =>
        subject === "TypeScript components." ? [target] : []
      )
      expect(subjects).toEqual(["export function Card() {\n  return <div />\n}\n"])
      expect(Array.some(Array.flatten(asked), ({ subject }) => subject === "TypeScript tests.")).toBe(false)

      const estimate = yield* Estimate.estimate({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(estimate.atLeast.outsideConcerns).toBe(5)
      const encoded = yield* S.encodeEffect(Estimate.Estimate)(estimate)
      expect(Estimate.format(encoded)).toContain("5 checks left out for being outside their traits' concerns")
    })
  )

  it.effect("leave every check in place when no trait names any, and add nothing to the usage", () =>
    Effect.gen(function* () {
      const plain = trait({ name: "no-secrets", subject: "TypeScript code.", assertion: "No secrets." })
      const { layer, project } = yield* workspace({ files: { "a.ts": "if (x) { y() }" }, own: [plain], answer })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(report.files[0]?.checks).toHaveLength(1)
      expect(report.usage).not.toHaveProperty("outsideConcerns")
      expect(report.traits).toEqual([name("no-secrets")])
    })
  )

  it.effect("are tried against the whole file for a trait with a prelude", () =>
    Effect.gen(function* () {
      const prepared = trait({
        name: "checked-routes",
        subject: "TypeScript routes.",
        assertion: "Routes check access.",
        concerns: "route-handler",
        prelude: TraitPreludeStep.make("List the callers.")
      })
      const { layer, project } = yield* workspace({
        files: {
          "app/route.ts": 'import x from "x"\nexport async function GET() {\n  return x\n}\n',
          "src/sum.ts": "export const sum = 1\n"
        },
        own: [prepared],
        answer
      })
      const segmentation = Effect.succeed((_: string, text: string) =>
        pipe(text, String.startsWith("import"))
          ? [
              { start: 0, end: 18 },
              { start: 18, end: text.length }
            ]
          : [{ start: 0, end: text.length }]
      )
      const estimate = yield* Estimate.estimate({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      // The route file is asked about once, as a whole, and the other file not at all.
      expect(estimate.atLeast).toMatchObject({ requests: 1, outsideConcerns: 1 })
    })
  )
})
