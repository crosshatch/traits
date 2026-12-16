import { Array } from "effect"

import { Line } from "../schema/Line.ts"

/**
 * Maps UTF-16 offsets in `source` to lines. Scans only as far as requested, and
 * keeps earlier lines available for lookups that arrive out of order.
 */
export const make = (source: string) => {
  const breaks = /\r\n?|\n/gu
  const starts: Array<number> = [0]
  let next = breaks.exec(source)
  return (offset: number) => {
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
    return Line.make(low)
  }
}
