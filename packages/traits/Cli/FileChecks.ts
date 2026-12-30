import * as Array from "effect/Array"
import * as Number from "effect/Number"
import * as Order from "effect/Order"
import * as String from "effect/String"

import type { PositionRange, WorkspacePath } from "../schema/index.ts"

export interface Row {
  readonly path: WorkspacePath
  readonly location?: PositionRange.PositionRange | undefined
  readonly trait: WorkspacePath
}

export const displayPath = (path: WorkspacePath) => String.replace(path, /\p{Cc}/gu, " ")

const order = Order.combineAll<Row>([
  Order.mapInput(Number.Order, (row: Row) => row.location?.start.line ?? 0),
  Order.mapInput(Number.Order, (row: Row) => row.location?.start.column ?? 0),
  Order.mapInput(Number.Order, (row: Row) => row.location?.end.line ?? 0),
  Order.mapInput(Number.Order, (row: Row) => row.location?.end.column ?? 0),
  Order.mapInput(String.Order, (row: Row) => row.trait)
])

/** Keep file order independent of request completion and sort ranges numerically. */
export const byFile = <A extends { readonly row: Row }>(rows: Iterable<A>) => {
  const files = Map.groupBy(rows, (entry) => entry.row.path)
  return Array.map(Array.sort(files.keys(), String.Order), (path) => ({
    path: displayPath(path),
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
