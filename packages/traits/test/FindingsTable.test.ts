import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import { String } from "effect"

import * as Table from "../Cli/FindingsTable.ts"

const rows: ReadonlyArray<Table.Row> = [
  { status: "disputed", trait: "示例", location: "file.ts:2:5-3:1" },
  { status: "violation", trait: "example", location: "other.ts" }
]

describe("findings table", () => {
  it("aligns mixed statuses and wide characters in plain output", () => {
    assert.deepEqual(String.split(Table.render(rows, { columns: undefined, color: false }), "\n"), [
      "Status     Trait    Location",
      "disputed   示例     file.ts:2:5-3:1",
      "violation  example  other.ts"
    ])
  })

  it("defines only the statuses shown, once each and in muted text", () => {
    const display = { columns: 80, color: true }
    const uncertain = { status: "inconclusive", trait: "example", location: "a.ts" } as const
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
      Table.renderDefinitions([{ status: "violation", trait: "example", location: "a.ts" }], display),
      ""
    )
  })

  it("fits exactly with or without color", () => {
    const plain = Table.render(rows, { columns: 37, color: false })
    const colored = Table.render(rows, { columns: 37, color: true })
    assert.include(plain, "─")
    assert.include(colored, "\u001B[36mdisputed")
    assert.include(colored, "\u001B[31mviolation")
    assert.strictEqual(stripVTControlCharacters(colored), plain)
  })

  it("stacks rows without splitting a source range when one column short", () => {
    assert.deepEqual(String.split(Table.render(rows, { columns: 36, color: false }), "\n"), [
      "  disputed   示例",
      "    file.ts:2:5-3:1",
      "",
      "  violation  example",
      "    other.ts"
    ])
  })

  it("keeps explanations with their findings and omits empty tables", () => {
    const display = { columns: 80, color: true }
    assert.strictEqual(Table.render([], display), "")
    const message = Table.render(
      [
        { status: "incomplete", trait: "example", location: "a.ts", details: ["Budget exhausted."] },
        { status: "inconclusive", trait: "sample", location: "b.ts" }
      ],
      display
    )
    assert.include(message, "\u001B[33mincomplete")
    assert.include(message, "\u001B[33minconclusive")
    assert.include(message, "a.ts\n    Budget exhausted.\n")
  })
})
