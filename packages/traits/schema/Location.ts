import { Schema as S } from "effect"

import { Position } from "./Position.ts"

/** A half-open range in the original source. */
export type Location = typeof Location.Type
export const Location = S.Struct({
  start: Position,
  end: Position
})
  .annotate({ description: "Inclusive start and exclusive end, with one-based lines and UTF-16 columns." })
  .check(
    S.makeFilter(({ start, end }) => end.line > start.line || (end.line === start.line && end.column > start.column), {
      message: "The exclusive end must follow the start."
    })
  )

export const equivalence = S.toEquivalence(S.UndefinedOr(Location))
