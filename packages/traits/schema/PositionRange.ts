import * as S from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"

import { Position, PositionFromString } from "./Position.ts"

const before = (a: Position, b: Position) => a.line < b.line || (a.line === b.line && a.column < b.column)

/** A half-open range in the original source. */
export type PositionRange = typeof PositionRange.Type
export const PositionRange = S.Struct({
  start: Position,
  end: Position
})
  .annotate({ description: "Inclusive start and exclusive end, with one-based lines and UTF-16 columns." })
  .check(
    S.makeFilter((range) => before(range.start, range.end), {
      identifier: "OrderedPositions",
      title: "Ordered positions",
      description: "The exclusive end position follows the start position.",
      message: "The exclusive end must follow the start."
    })
  )

export const PositionRangeFromString = S.TemplateLiteralParser([PositionFromString, "-", PositionFromString]).pipe(
  S.decodeTo(
    S.toType(PositionRange),
    SchemaTransformation.transform({
      decode: ([start, , end]) => ({ start, end }),
      encode: (range) => [range.start, "-", range.end] as const
    })
  )
)

/** The same coordinates as PositionRangeFromString, with undefined for the whole file. */
export const key = (location: PositionRange | undefined) =>
  location === undefined
    ? undefined
    : `${location.start.line}:${location.start.column}-${location.end.line}:${location.end.column}`

/** Index one file and trait at a time, preserving the first match for repeated locations. */
export const index = <A extends { readonly location?: PositionRange }>(items: ReadonlyArray<A>) => {
  const byLocation = new Map<string | undefined, A>()
  for (const item of items) {
    byLocation.getOrInsert(key(item.location), item)
  }
  return byLocation
}

export const equals = S.toEquivalence(S.UndefinedOr(PositionRange))

export const overlaps = (a: PositionRange, b: PositionRange) => before(a.start, b.end) && before(b.start, a.end)
