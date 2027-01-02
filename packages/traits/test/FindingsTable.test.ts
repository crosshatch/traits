import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import * as String from "effect/String"

import * as Display from "../Cli/Display.ts"
import * as Table from "../Cli/FindingsTable.ts"
import { Column, Line } from "../schema/index.ts"

const position = (line: number, column: number) => ({ line: Line.make(line), column: Column.make(column) })
const location = { start: position(2, 5), end: position(3, 1) }
const rows: ReadonlyArray<Table.Row<string>> = [
  { status: "dismissed", row: { trait: "示例", path: "file.ts", location } },
  { status: "suspicion", row: { trait: "example", path: "other.ts" } }
]

const render = (items: ReadonlyArray<Table.Row<string>>, display: Display.Display) =>
  Table.render({
    rows: items,
    display,
    renderStatus: (status, output) => Display.style({ display: output, color: "cyan", text: status })
  })

describe("findings table", () => {
  it("groups statuses by file and sorts numeric source ranges before trait paths", () => {
    const output = render(
      [
        {
          status: "suspicion",
          row: { path: "file.ts", trait: "alpha", location: { start: position(10, 1), end: position(11, 2) } }
        },
        ...rows,
        { status: "uncertain", row: { path: "file.ts", trait: "beta", location } }
      ],
      { columns: undefined, color: false }
    )
    assert.deepEqual(String.split(output, "\n"), [
      "file.ts",
      "  uncertain  2:5–3:1    beta",
      "  dismissed  2:5–3:1    示例",
      "  suspicion  10:1–11:2  alpha",
      "",
      "other.ts",
      "  suspicion  example"
    ])
  })

  it("keeps full trait paths on narrow displays and strips control characters", () => {
    const output = render(
      [
        { status: "suspicion", row: { path: "a.ts", trait: "traits/local/example.trait" } },
        { status: "suspicion", row: { path: "a.ts", trait: "traits/another\nteam/example.trait" } }
      ],
      { columns: 20, color: false }
    )
    assert.deepEqual(String.split(output, "\n"), [
      "  a.ts",
      "    suspicion",
      "      traits/another team/example.trait",
      "",
      "    suspicion",
      "      traits/local/example.trait"
    ])
  })

  it("fits exactly with or without color", () => {
    const plain = render(rows, { columns: 37, color: false })
    const colored = render(rows, { columns: 37, color: true })
    assert.include(colored, "\u001B[1mfile.ts")
    assert.include(colored, "\u001B[2m2:5–3:1")
    assert.include(colored, "\u001B[36mdismissed")
    assert.strictEqual(stripVTControlCharacters(colored), plain)
  })

  it("stacks narrow rows without losing the range or trait", () => {
    assert.deepEqual(String.split(render(rows, { columns: 20, color: false }), "\n"), [
      "  file.ts",
      "    dismissed",
      "      2:5–3:1",
      "      示例",
      "",
      "  other.ts",
      "    suspicion",
      "      example"
    ])
  })

  it("keeps explanations with their findings and omits empty tables", () => {
    const display = { columns: 80, color: true }
    assert.strictEqual(render([], display), "")
    const message = render(
      [
        { status: "incomplete", row: { trait: "example", path: "a.ts" }, details: ["The model timed out."] },
        { status: "uncertain", row: { trait: "sample", path: "b.ts" } }
      ],
      display
    )
    assert.include(message, "example\n      The model timed out.\n")
  })
})
