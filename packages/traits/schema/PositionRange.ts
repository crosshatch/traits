import { Schema as S, SchemaTransformation } from "effect"

import { Position, PositionFromString } from "./Position.ts"

/** A half-open range in the original source. */
export type PositionRange = typeof PositionRange.Type
export const PositionRange = S.Struct({
  start: Position,
  end: Position
})
  .annotate({ description: "Inclusive start and exclusive end, with one-based lines and UTF-16 columns." })
  .check(
    S.makeFilter(({ start, end }) => end.line > start.line || (end.line === start.line && end.column > start.column), {
      message: "The exclusive end must follow the start."
    })
  )

const PositionRangeParts = S.TemplateLiteralParser([PositionFromString, "-", PositionFromString])

export const PositionRangeFromString = PositionRangeParts.pipe(
  S.decodeTo(
    S.toType(PositionRange),
    SchemaTransformation.transform({
      decode: ([start, , end]) => ({ start, end }),
      encode: ({ start, end }) => [start, "-", end] as const
    })
  )
)

export const equivalence = S.toEquivalence(S.UndefinedOr(PositionRange))
