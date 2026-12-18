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
