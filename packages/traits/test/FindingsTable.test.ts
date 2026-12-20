import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import { String } from "effect"

import * as Table from "../Cli/FindingsTable.ts"
import { Column } from "../schema/Column.ts"
import { Line } from "../schema/Line.ts"

const position = (line: number, column: number) => ({ line: Line.make(line), column: Column.make(column) })
const location = { start: position(2, 5), end: position(3, 1) }
const rows: ReadonlyArray<Table.Row> = [
  { status: "disputed", row: { trait: "示例", path: "file.ts", location } },
  { status: "violation", row: { trait: "example", path: "other.ts" } }
]

describe("findings table", () => {
  it("groups statuses by file and sorts numeric source ranges before trait names", () => {
    const output = Table.render(
      [
        {
          status: "violation",
          row: { path: "file.ts", trait: "alpha", location: { start: position(10, 1), end: position(11, 2) } }
        },
        ...rows,
        { status: "inconclusive", row: { path: "file.ts", trait: "beta", location } }
      ],
      { columns: undefined, color: false }
    )
    assert.deepEqual(String.split(output, "\n"), [
      "file.ts",
      "  inconclusive  2:5–3:1    beta",
      "  disputed      2:5–3:1    示例",
      "  violation     10:1–11:2  alpha",
      "",
      "other.ts",
      "  violation  example"
    ])
  })

  it("defines only the statuses shown, once each and in muted text", () => {
    const display = { columns: 80, color: true }
    const uncertain = { status: "inconclusive", row: { trait: "example", path: "a.ts" } } as const
    const text = Table.renderDefinitions([...rows, uncertain, uncertain], display)
    assert.include(text, "\u001B[2m")
    assert.deepEqual(String.split(stripVTControlCharacters(text), "\n"), [
      "  Definitions",
      "",
      "  Inconclusive  The model was unsure whether the trait applies",
      "                or whether the code satisfies it.",
      "  Disputed      The reviewing agent flagged a false positive.",
      "                It no longer counts as a violation."
    ])
    assert.strictEqual(Table.renderDefinitions([], display), "")
    assert.strictEqual(
      Table.renderDefinitions([{ status: "violation", row: { trait: "example", path: "a.ts" } }], display),
      ""
    )
  })

  it("fits exactly with or without color", () => {
    const plain = Table.render(rows, { columns: 37, color: false })
    const colored = Table.render(rows, { columns: 37, color: true })
    assert.include(colored, "\u001B[1mfile.ts")
    assert.include(colored, "\u001B[2m2:5–3:1")
    assert.include(colored, "\u001B[36mdisputed")
    assert.include(colored, "\u001B[31mviolation")
    assert.strictEqual(stripVTControlCharacters(colored), plain)
  })

  it("stacks narrow rows without losing the range or trait", () => {
    assert.deepEqual(String.split(Table.render(rows, { columns: 20, color: false }), "\n"), [
      "  file.ts",
      "    disputed",
      "      2:5–3:1",
      "      示例",
      "",
      "  other.ts",
      "    violation",
      "      example"
    ])
  })

  it("keeps explanations with their findings and omits empty tables", () => {
    const display = { columns: 80, color: true }
    assert.strictEqual(Table.render([], display), "")
    const message = Table.render(
      [
        { status: "incomplete", row: { trait: "example", path: "a.ts" }, details: ["Allowance exhausted."] },
        { status: "inconclusive", row: { trait: "sample", path: "b.ts" } }
      ],
      display
    )
    assert.include(message, "\u001B[33mincomplete")
    assert.include(message, "\u001B[33minconclusive")
    assert.include(message, "example\n      Allowance exhausted.\n")
  })
})
