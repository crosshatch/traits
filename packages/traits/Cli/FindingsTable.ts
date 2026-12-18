import { Array } from "effect"

import * as Display from "./Display.ts"
import * as Table from "./Table.ts"

const colors = {
  violation: "red",
  disputed: "cyan",
  incomplete: "yellow",
  inconclusive: "yellow"
} as const

export interface Row {
  readonly status: keyof typeof colors
  readonly trait: string
  readonly location: string
  readonly details?: ReadonlyArray<string>
}

export const render = (rows: ReadonlyArray<Row>, display: Display.Display): string =>
  Table.render(
    rows,
    display,
    [
      { header: "Status", cell: (row) => Display.style(display, colors[row.status], row.status) },
      { header: "Trait", cell: (row) => Display.style(display, "bold", row.trait) },
      { header: "Location", cell: (row) => row.location }
    ],
    (row) => row.details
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
