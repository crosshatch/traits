import { Array, String } from "effect"

import * as Display from "./Display.ts"
import * as FileChecks from "./FileChecks.ts"
import * as Table from "./Table.ts"

const colors = {
  violation: "red",
  disputed: "cyan",
  incomplete: "yellow",
  inconclusive: "yellow"
} as const

export interface Row {
  readonly row: FileChecks.Row
  readonly status: keyof typeof colors
  readonly details?: ReadonlyArray<string>
}

export const render = (rows: ReadonlyArray<Row>, display: Display.Display): string =>
  Array.join(
    Array.map(FileChecks.byFile(rows), (file) => {
      const columns: Array<Table.Column<Row>> = [
        { cell: (row) => Display.style(display, colors[row.status], row.status) }
      ]
      if (Array.some(file.rows, ({ row }) => row.location !== undefined)) {
        columns.push({ cell: ({ row }) => Display.style(display, "dim", FileChecks.range(row)) })
      }
      columns.push({ cell: ({ row }) => row.trait })
      const heading = Display.indent(display, Display.style(display, "bold", file.path))
      const body = Table.render(
        file.rows,
        {
          ...display,
          columns: display.columns === undefined ? undefined : display.columns - 2
        },
        columns,
        (row) => row.details
      )
      return `${heading}\n${String.replace(body, /^(?=.)/gmu, "  ")}`
    }),
    "\n\n"
  )

export const renderDefinitions = (rows: ReadonlyArray<Row>, display: Display.Display) => {
  const lines: Array<string> = []
  if (Array.some(rows, (row) => row.status === "inconclusive")) {
    lines.push(
      "Inconclusive  The model was unsure whether the trait applies",
      "              or whether the code satisfies it."
    )
  }
  if (Array.some(rows, (row) => row.status === "disputed")) {
    lines.push(
      "Disputed      The reviewing agent flagged a false positive.",
      "              It no longer counts as a violation."
    )
  }
  if (lines.length === 0) return ""
  return Display.style(display, "dim", Display.indent(display, `Definitions\n\n${Array.join(lines, "\n")}`))
}
