import { Schema as S } from "effect"

import { Line } from "./Line.ts"

/** An inclusive range of file lines, counted from 1. */
export type Location = typeof Location.Type
export const Location = S.Struct({
  start: Line,
  end: Line
})
  .check(S.makeFilter(({ start, end }) => end >= start, { message: "The last line must be at or after the first." }))
  .annotate({ description: "An inclusive range of file lines, counted from 1." })
