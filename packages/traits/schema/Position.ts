import { Array, Schema as S } from "effect"

import { Column } from "./Column.ts"
import { Line } from "./Line.ts"
import type { Offset } from "./Offset.ts"

export type Position = typeof Position.Type
export const Position = S.Struct({
  line: Line,
  column: Column
})

/**
 * Maps UTF-16 offsets in `source` to positions. Scans only as far as requested, and
 * keeps earlier lines available for lookups that arrive out of order.
 */
export const fromOffset = (source: string) => {
  const breaks = /\r\n?|\n/gu
  const starts: Array<number> = [0]
  let next = breaks.exec(source)
  return (offset: Offset): Position => {
    while (next !== null && next.index + next[0].length <= offset) {
      starts.push(next.index + next[0].length)
      next = breaks.exec(source)
    }
    let low = 1
    let high = starts.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (Array.getUnsafe(starts, mid) <= offset) low = mid + 1
      else high = mid
    }
    return { line: Line.make(low), column: Column.make(offset - Array.getUnsafe(starts, low - 1) + 1) }
  }
}
