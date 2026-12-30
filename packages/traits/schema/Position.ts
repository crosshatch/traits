import * as Array from "effect/Array"
import * as S from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"

import { Column } from "./Column.ts"
import { Line } from "./Line.ts"
import type { Offset } from "./Offset.ts"

/** A line and column in a file. */
export type Position = typeof Position.Type
export const Position = S.Struct({
  line: Line,
  column: Column
}).annotate({ identifier: "Position" })

export const PositionFromString = S.TemplateLiteralParser([Line, ":", Column]).pipe(
  S.decodeTo(
    S.toType(Position),
    SchemaTransformation.transform({
      decode: ([line, , column]) => ({ line, column }),
      encode: (position) => [position.line, ":", position.column] as const
    })
  )
)

/** Maps UTF-16 offsets in `source` to positions, scanning only as far as requested and keeping earlier lines for out-of-order lookups. */
export type PositionLookup = (offset: Offset) => Position

export const fromOffset = (source: string): PositionLookup => {
  const breaks = /\r\n?|\n/gu
  const starts: Array<number> = [0]
  let next = breaks.exec(source)
  return (offset) => {
    while (next !== null && next.index + next[0].length <= offset) {
      starts.push(next.index + next[0].length)
      next = breaks.exec(source)
    }
    let low = 1
    let high = starts.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (Array.getUnsafe(starts, mid) <= offset) {
        low = mid + 1
      } else {
        high = mid
      }
    }
    return { line: Line.make(low), column: Column.make(offset - Array.getUnsafe(starts, low - 1) + 1) }
  }
}
