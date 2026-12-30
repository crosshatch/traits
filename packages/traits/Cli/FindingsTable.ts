import * as Array from "effect/Array"
import * as String from "effect/String"

import * as Display from "./Display.ts"
import * as FileChecks from "./FileChecks.ts"
import * as Table from "./Table.ts"

export interface Row<Status> {
  readonly row: FileChecks.Row
  readonly status: Status
  readonly details?: ReadonlyArray<string>
}

export const render = <Status>({
  rows,
  display,
  renderStatus
}: {
  readonly rows: ReadonlyArray<Row<Status>>
  readonly display: Display.Display
  readonly renderStatus: (status: Status, display: Display.Display) => string
}): string =>
  Array.join(
    Array.map(FileChecks.byFile(rows), (file) => {
      const columns: Array<Table.Column<Row<Status>>> = [{ cell: (entry) => renderStatus(entry.status, display) }]
      if (Array.some(file.rows, (entry) => entry.row.location !== undefined)) {
        columns.push({ cell: (entry) => Display.style({ display, color: "dim", text: FileChecks.range(entry.row) }) })
      }
      columns.push({ cell: (entry) => FileChecks.displayPath(entry.row.trait) })
      const heading = Display.indent({ display, text: Display.style({ display, color: "bold", text: file.path }) })
      const body = Table.render({
        rows: file.rows,
        display: {
          ...display,
          columns: display.columns === undefined ? undefined : display.columns - 2
        },
        columns,
        details: (row) => row.details
      })
      return `${heading}\n${String.replace(body, /^(?=.)/gmu, "  ")}`
    }),
    "\n\n"
  )
