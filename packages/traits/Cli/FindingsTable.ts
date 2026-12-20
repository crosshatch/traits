import { Array, Record, String } from "effect"

import * as Display from "./Display.ts"
import * as FileChecks from "./FileChecks.ts"
import * as Table from "./Table.ts"

export type Statuses = typeof Statuses
export const Statuses = {
  Violation: { label: "violation", color: "red", definition: "The model found that the code violates the trait." },
  Compliant: { label: "compliant", color: "green", definition: "The model found that the code satisfies the trait." },
  NotApplicable: { label: "not-applicable", color: "dim", definition: "The trait does not apply to this code." },
  Incomplete: { label: "incomplete", color: "yellow", definition: "Traits could not finish the check." },
  Inconclusive: {
    label: "inconclusive",
    color: "yellow",
    definition: "The model was unsure whether the trait applies or holds."
  },
  Dismissed: {
    label: "dismissed",
    color: "cyan",
    definition: "The reviewer marked the violation as a false positive."
  }
} as const

export interface Row {
  readonly row: FileChecks.Row
  readonly status: keyof Statuses
  readonly details?: ReadonlyArray<string>
}

export const render = (rows: ReadonlyArray<Row>, display: Display.Display): string =>
  Array.join(
    Array.map(FileChecks.byFile(rows), (file) => {
      const columns: Array<Table.Column<Row>> = [
        {
          cell: (row) => {
            const { label, color } = Statuses[row.status]
            return Display.style(display, color, label)
          }
        }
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
  if (rows.length === 0) return ""
  const shown = new Set(Array.map(rows, (row) => row.status))
  const entries = Array.filter(Record.toEntries(Statuses), ([status]) => shown.has(status))
  const body = Table.render(entries, display, [
    { cell: ([, { label }]) => String.capitalize(String.replace(label, "-", " ")) },
    { cell: ([, { definition }]) => definition }
  ])
  return Display.style(display, "dim", `${Display.indent(display, "Definitions")}\n\n${body}`)
}
