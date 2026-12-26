import { String } from "effect"

import { largestFitting } from "../../util/largestFitting.ts"
import { splitsPair } from "../../util/splitsPair.ts"
import type { SegmentationPolicy } from "../SegmentationPolicy.ts"
import type { TokenCounter } from "../TokenCounter.ts"

type Range = readonly [start: number, end: number]

/** Splits a range of `content` into ranges that fit the token budget: the whole range when it fits, otherwise overlapping windows. */
export type Splitter = (start: number, end: number) => Generator<Range>

export const make = ({
  content,
  policy: { maxTokens, overlapTokens },
  counter: { fits }
}: {
  readonly content: string
  readonly policy: typeof SegmentationPolicy.Service
  readonly counter: typeof TokenCounter.Service
}): Splitter => {
  const windowSize = (start: number, end: number) =>
    largestFitting({
      length: end - start,
      limit: maxTokens,
      fits: (n) => {
        const to = start + n
        return fits(String.slice(content, start, splitsPair(content, to) ? to - 1 : to), maxTokens)
      }
    })

  return function* (start: number, end: number): Generator<Range> {
    // Probe incrementally so even a single enormous unit can be consumed lazily.
    const size = windowSize(start, end)
    if (size === end - start) yield [start, end]
    else yield* windows({ start, end, firstSize: size })
  }

  function* windows({
    start,
    end,
    firstSize
  }: {
    readonly start: number
    readonly end: number
    readonly firstSize: number
  }): Generator<Range> {
    let cursor = start
    let previousEnd = start
    while (cursor < end) {
      const from = cursor
      const size = from === start ? firstSize : windowSize(from, end)
      let stop = from + size
      if (splitsPair(content, stop)) stop--
      if (stop <= previousEnd) {
        if (from === previousEnd) throw new RangeError("Token budget cannot fit a single character")
        cursor = previousEnd
        continue
      }
      if (stop < end) {
        // Prefer a nearby line break without sacrificing more than an eighth of the window.
        const tail = String.slice(content, stop - Math.floor(size / 8), stop)
        const afterBreak = /\n(?<rest>[^\n]*)$/u.exec(tail)?.groups?.rest
        if (
          afterBreak !== undefined &&
          stop - afterBreak.length > previousEnd &&
          fits(String.slice(content, from, stop - afterBreak.length), maxTokens)
        )
          stop -= afterBreak.length
      }
      yield [from, stop]
      if (stop === end) return
      previousEnd = stop
      const overlap = largestFitting({
        length: stop - from - 1,
        limit: overlapTokens,
        fits: (n) => {
          const at = stop - n
          return fits(String.slice(content, splitsPair(content, at) ? at + 1 : at, stop), overlapTokens)
        }
      })
      cursor = stop - overlap
      if (splitsPair(content, cursor)) cursor++
    }
  }
}
