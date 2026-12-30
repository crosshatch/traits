import * as Array from "effect/Array"
import * as CliOutput from "effect/cli/CliOutput"
import * as String from "effect/String"

import * as Display from "./Display.ts"

export interface Column<A> {
  readonly header?: string
  readonly cell: (row: A) => string
}

/** Align styled cells by visible width. Move overflowing cells to indented lines without truncation. */
export const render = <A>({
  rows,
  display,
  columns,
  details
}: {
  readonly rows: ReadonlyArray<A>
  readonly display: Display.Display
  readonly columns: ReadonlyArray<Column<A>>
  readonly details?: ((row: A) => ReadonlyArray<string> | undefined) | undefined
}): string => {
  if (Array.isReadonlyArrayEmpty(rows) || Array.isReadonlyArrayEmpty(columns)) {
    return ""
  }
  const headers = Array.map(columns, (column) => column.header ?? "")
  const widths = Array.map(headers, CliOutput.displayWidth)
  const body = Array.map(rows, (row) => ({
    cells: Array.map(columns, (column, index) => {
      const text = column.cell(row)
      widths[index] = Math.max(widths[index]!, CliOutput.displayWidth(text))
      return text
    }),
    details: details?.(row)
  }))
  let total = 0
  let inline = 0
  for (const size of widths) {
    total += size + 2
    if (display.columns !== undefined && total > display.columns) {
      break
    }
    inline++
  }
  const stacked = inline < columns.length
  inline = Math.max(1, inline)
  const line = (cells: ReadonlyArray<string>) =>
    Array.join(
      Array.map(cells, (text, index) =>
        index === cells.length - 1
          ? text
          : `${text}${String.repeat(" ", widths[index]! - CliOutput.displayWidth(text))}`
      ),
      "  "
    )
  const lines: Array<string> = []
  if (!stacked && Array.some(columns, (column) => column.header !== undefined)) {
    lines.push(Display.style({ display, color: "dim", text: Display.indent({ display, text: line(headers) }) }))
    if (display.columns !== undefined) {
      lines.push(
        Display.style({ display, color: "dim", text: Display.indent({ display, text: String.repeat("─", total - 2) }) })
      )
    }
  }
  for (const row of body) {
    if (stacked && Array.isReadonlyArrayNonEmpty(lines)) {
      lines.push("")
    }
    lines.push(Display.indent({ display, text: line(Array.take(row.cells, inline)) }))
    for (const cell of Array.drop(row.cells, inline)) {
      lines.push(`  ${Display.indent({ display, text: cell })}`)
    }
    for (const detail of row.details ?? []) {
      lines.push(`  ${Display.indent({ display, text: detail })}`)
    }
  }
  return Array.join(lines, "\n")
}
