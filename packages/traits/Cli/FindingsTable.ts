import { Array, String } from "effect"

import * as Display from "./Display.ts"
import * as FileChecks from "./FileChecks.ts"
import * as Table from "./Table.ts"

export interface Row<Status> {
  readonly row: FileChecks.Row
  readonly status: Status
  readonly details?: ReadonlyArray<string>
}

export const render = <Status>(
  rows: ReadonlyArray<Row<Status>>,
  display: Display.Display,
  renderStatus: (status: Status, display: Display.Display) => string
): string =>
  Array.join(
    Array.map(FileChecks.byFile(rows), (file) => {
      const columns: Array<Table.Column<Row<Status>>> = [{ cell: ({ status }) => renderStatus(status, display) }]
      if (Array.some(file.rows, ({ row }) => row.location !== undefined)) {
        columns.push({ cell: ({ row }) => Display.style(display, "dim", FileChecks.range(row)) })
      }
      columns.push({ cell: ({ row }) => FileChecks.displayPath(row.trait) })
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
