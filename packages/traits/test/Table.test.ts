import { assert, describe, it } from "@effect/vitest"
import * as String from "effect/String"

import * as Table from "../Cli/Table.ts"

const columns: ReadonlyArray<Table.Column<string>> = [
  { header: "Name", cell: (name) => name },
  { header: "Count", cell: () => "12" },
  { header: "Mode", cell: () => "read" },
  { header: "Command", cell: () => "tool --check" }
]

describe("table layout", () => {
  it("keeps as many columns together as fit and preserves the others in order", () => {
    const result = Table.render({ rows: ["demo"], display: { columns: 13, color: false }, columns })
    assert.deepEqual(String.split(result, "\n"), ["  demo  12", "    read", "    tool --check"])
  })

  it("keeps the first cell even if it exceeds the available width", () => {
    const result = Table.render({ rows: ["long name"], display: { columns: 3, color: false }, columns })
    assert.deepEqual(String.split(result, "\n"), ["  long name", "    12", "    read", "    tool --check"])
  })
})
