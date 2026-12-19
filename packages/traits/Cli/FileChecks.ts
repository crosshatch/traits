import { Array, Number, Order, String } from "effect"

import type { PositionRange } from "../schema/PositionRange.ts"

export interface Row {
  readonly path: string
  readonly location?: PositionRange | undefined
  readonly trait: string
}

const order = Order.make<Row>(
  (a, b) =>
    Number.Order(a.location?.start.line ?? 0, b.location?.start.line ?? 0) ||
    Number.Order(a.location?.start.column ?? 0, b.location?.start.column ?? 0) ||
    Number.Order(a.location?.end.line ?? 0, b.location?.end.line ?? 0) ||
    Number.Order(a.location?.end.column ?? 0, b.location?.end.column ?? 0) ||
    String.Order(a.trait, b.trait)
)

/** Keep file order independent of request completion and sort ranges numerically. */
export const byFile = <A extends { readonly row: Row }>(rows: Iterable<A>) => {
  const files = Map.groupBy(rows, ({ row }) => row.path)
  return Array.map(Array.sort(files.keys(), String.Order), (path) => ({
    path: String.replace(path, /\p{Cc}/gu, " "),
    rows: Array.sort(
      files.get(path)!,
      Order.mapInput(order, (item: A) => item.row)
    )
  }))
}

export const range = ({ location }: Row) =>
  location === undefined
    ? "whole file"
    : `${location.start.line}:${location.start.column}–${location.end.line}:${location.end.column}`
