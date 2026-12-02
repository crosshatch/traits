import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Array, Effect, Layer, Option, pipe, Schema as S, String } from "effect"
import { UserDirectories } from "effect/persistence"

import * as Estimate from "../Estimate/Estimate.ts"
import * as Imports from "../local/Imports/Imports.ts"
import * as Segmentation from "../local/Segmentation/Segmentation.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { TraitUse, usesAny } from "../Trait/TraitUses.ts"
import { usedModules } from "../TraitRun/ImportFacts.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { half, trait, workspace } from "./_memoryWorkspace.ts"

const margin = (text: string) => pipe(text, String.stripMargin, String.trimStart)

const component = margin(`
  |import React, { useEffect as useMountEffect, useState } from "react"
  |import * as Effect from "effect/Effect"
  |import type { Row } from "../model/row.ts"
  |import "./styles.css"
  |
  |export const Counter = () => {
  |  const [count, setCount] = useState(0)
  |  useMountEffect(() => setCount(1), [])
  |  return <p>{count}</p>
  |}
  |
  |export const load = (row: Row) => Effect.succeed(row)
  |
  |export const twice = (n: number) => n * 2
  |
  |const lazy = () => import("lodash")
  |`)

const service = margin(`
  |from __future__ import annotations
  |import os.path
  |import sqlalchemy as sa
  |from sqlalchemy.orm import (
  |    Session,
  |    relationship as rel,
  |)
  |from .models import Account
  |from ..shared.util import *
  |
  |def count(session: Session) -> int:
  |    return session.scalar(sa.select(sa.func.count()).select_from(Account))
  |`)

const modulesOf = (used: ReadonlyArray<{ readonly module: string; readonly names: ReadonlySet<string> }>) =>
  Array.map(used, ({ module, names }) => [module, Array.sort(Array.fromIterable(names), String.Order)])

const use = (text: string) => TraitUse.make(text)

layer(Layer.mergeAll(NodeServices.layer, UserDirectories.layer))((it) => {
  it.effect(
    "reads the imports of a script with the parser, with relative modules made paths from the workspace root",
    () =>
      Effect.gen(function* () {
        const scan = yield* Imports.prepare
        expect(scan("src/ui/counter.tsx", component)).toEqual(
          Option.some([
            { module: "react", imported: "default", local: "React" },
            { module: "react", imported: "useEffect", local: "useMountEffect" },
            { module: "react", imported: "useState", local: "useState" },
            { module: "effect/Effect", imported: "*", local: "Effect" },
            { module: "src/model/row", imported: "Row", local: "Row" },
            { module: "src/ui/styles.css", imported: "*", local: undefined },
            { module: "lodash", imported: "*", local: undefined }
          ])
        )
      })
  )

  it.effect("reads the imports of a Python file from its import statements, relative ones as paths", () =>
    Effect.gen(function* () {
      const scan = yield* Imports.prepare
      expect(scan("app/billing/service.py", service)).toEqual(
        Option.some([
          { module: "__future__", imported: "annotations", local: "annotations" },
          { module: "sqlalchemy.orm", imported: "Session", local: "Session" },
          { module: "sqlalchemy.orm", imported: "relationship", local: "rel" },
          { module: "app/billing/models", imported: "Account", local: "Account" },
          { module: "app/shared/util", imported: "*", local: undefined },
          { module: "os.path", imported: "*", local: "os" },
          { module: "sqlalchemy", imported: "*", local: "sa" }
        ])
      )
    })
  )

  it.effect("reads no imports from other languages or from a script that does not parse, and reads a file once", () =>
    Effect.gen(function* () {
      const scan = yield* Imports.prepare
      expect(scan("notes.md", "import x from 'y'\n")).toEqual(Option.none())
      expect(scan("broken.ts", "import { from 'y'\n")).toEqual(Option.none())
      // The same path and text give back what was read the first time, not a new reading.
      expect(scan("src/ui/counter.tsx", component)).toBe(scan("src/ui/counter.tsx", component))
    })
  )

  it.effect("finds the modules each segment refers to, and gives a segment that refers to none all of them", () =>
    Effect.gen(function* () {
      const scan = yield* Imports.prepare
      const bindings = Option.getOrThrow(scan("src/ui/counter.tsx", component))
      const segment = yield* Segmentation.prepare([])
      const [imports, counter, load, twice] = Array.map(segment("src/ui/counter.tsx", component), ({ end, start }) =>
        modulesOf(pipe(component, String.slice(start, end), usedModules(bindings)))
      )
      // Modules loaded for their effects, or by import(), count as used everywhere.
      const everywhere = [
        ["src/ui/styles.css", ["*"]],
        ["lodash", ["*"]]
      ]
      expect(imports).toEqual([
        ["react", ["default", "useEffect", "useState"]],
        ["effect/Effect", ["*"]],
        ["src/model/row", ["Row"]],
        ...everywhere
      ])
      expect(counter).toEqual([["react", ["useEffect", "useState"]], ...everywhere])
      // A namespace's members are names used from its module.
      expect(load).toEqual([["effect/Effect", ["*", "succeed"]], ["src/model/row", ["Row"]], ...everywhere])
      expect(twice).toEqual(imports)
    })
  )

  it.effect("checks a trait only against the segments that use one of its imports, and counts the rest", () =>
    Effect.gen(function* () {
      const effects = trait({
        name: "effects-clean-up",
        subject: "React effects.",
        uses: use("react::useEffect"),
        assertion: "Every effect cleans up."
      })
      const queries = trait({
        name: "queries-are-bounded",
        subject: "Database queries.",
        uses: [use("sqlalchemy"), use("psycopg")],
        assertion: "Every query is bounded."
      })
      const anywhere = trait({ name: "short-functions", subject: "Functions.", assertion: "Functions are short." })
      const files = { "src/ui/counter.tsx": component, "app/billing/service.py": service, "notes.md": "# Notes" }
      const { layer, project, requests } = yield* workspace({
        files,
        own: [effects, queries, anywhere],
        answer: () => 0.9
      })
      const options = {
        files: project,
        selections: [],
        threshold: half,
        segmentation: Segmentation.prepare([]),
        imports: Imports.prepare
      }
      const report = yield* TraitRun.run(options).pipe(Effect.provide(layer))
      const made = yield* requests
      const asked = Array.map(
        Array.filter(Array.flatten(made), ({ subject }) => subject !== undefined),
        ({ subject, target }) => [subject, pipe(target, String.split("\n"), Array.headNonEmpty)]
      )
      expect(asked).toEqual(
        expect.arrayContaining([
          // The imports themselves use every module, and twice and lazy refer to no imported name, so they may use any.
          ["React effects.", 'import React, { useEffect as useMountEffect, useState } from "react"'],
          ["React effects.", "export const Counter = () => {"],
          ["React effects.", "export const twice = (n: number) => n * 2"],
          ["React effects.", 'const lazy = () => import("lodash")'],
          ["Database queries.", "from __future__ import annotations"],
          // A file whose imports are not read leaves no trait out.
          ["React effects.", "# Notes"],
          ["Database queries.", "# Notes"]
        ])
      )
      expect(Array.filter(asked, ([subject]) => subject === "Functions.")).toHaveLength(7)
      expect(Array.filter(asked, ([subject]) => subject === "React effects.")).toHaveLength(5)
      expect(Array.filter(asked, ([subject]) => subject === "Database queries.")).toHaveLength(2)
      // load and the Python file leave out the effects trait, and every script segment leaves out the queries trait.
      expect(report.usage.outsideUses).toBe(2 + 5)

      const estimate = yield* Estimate.estimate(options).pipe(Effect.provide(layer))
      expect(estimate.atLeast.outsideUses).toBe(7)
      const encoded = yield* S.encodeEffect(Estimate.Estimate)(estimate)
      expect(Estimate.format(encoded)).toContain("7 checks left out for code that does not use their traits' imports")
    })
  )

  it.effect("checks every trait against every segment, and counts nothing, when no imports are read", () =>
    Effect.gen(function* () {
      const effects = trait({
        name: "effects-clean-up",
        subject: "React effects.",
        uses: use("react::useEffect"),
        assertion: "Every effect cleans up."
      })
      const { layer, project } = yield* workspace({
        files: { "src/ui/counter.tsx": component },
        own: [effects],
        answer: () => 0.9
      })
      const report = yield* TraitRun.run({
        files: project,
        selections: [],
        threshold: half,
        segmentation: Segmentation.prepare([])
      }).pipe(Effect.provide(layer))
      expect(report.files[0]?.checks).toHaveLength(5)
      expect(report.usage.outsideUses).toBeUndefined()
    })
  )
})

layer(Layer.empty)((it) => {
  it.effect("matches a module and the modules within it, and a name imported from any of them", () =>
    Effect.sync(() => {
      const used = [{ module: "effect/Schema", names: new Set(["Struct"]) }]
      expect(usesAny(use("effect"))(used)).toBe(true)
      expect(usesAny(use("effect::Struct"))(used)).toBe(true)
      expect(usesAny(use("effect::Array"))(used)).toBe(false)
      expect(usesAny(use("eff"))(used)).toBe(false)
      expect(usesAny([use("zod"), use("effect/Schema")])(used)).toBe(true)
      expect(usesAny(use("sqlalchemy"))([{ module: "sqlalchemy.orm", names: new Set(["Session"]) }])).toBe(true)
    })
  )

  it.effect("reads uses from a trait file, and turns away an entry with spaces", () =>
    Effect.gen(function* () {
      const trait = yield* TraitFile.parse(
        "---\nname: a-trait\nuses:\n  - effect\n  - react::useEffect\npurpose: Why.\n---\n"
      )
      expect(trait.uses).toEqual(["effect", "react::useEffect"])
      const error = yield* Effect.flip(TraitFile.parse("---\nname: a-trait\nuses: two words\npurpose: Why.\n---\n"))
      expect(error.message).toContain("does not match the trait schema")
    })
  )
})
