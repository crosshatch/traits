import { Option, String } from "effect"

import type { SegmentationPolicy } from "../SegmentationPolicy.ts"
import type { TokenCounter } from "../TokenCounter.ts"

type Range = readonly [start: number, end: number]

/**
 * Splits a range of `content` into ranges that fit the token budget. A range that
 * already fits is returned whole. Otherwise it becomes overlapping windows.
 */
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
    fitLength({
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
      const overlap = fitLength({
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

// Preserve CRLF and surrogate pairs even when an individual line exceeds the cap.
const splitsPair = (text: string, at: number) =>
  (text[at - 1] === "\r" && text[at] === "\n") || Option.getOrElse(String.codePointAt(text, at - 1), () => 0) > 0xffff

// Tokenization changes at slice boundaries. Only return a length that actually fits.
const fitLength = ({
  length,
  limit,
  fits
}: {
  readonly length: number
  readonly limit: number
  readonly fits: (size: number) => boolean
}) => {
  let low = 0
  let high = Math.min(length, limit * 4)
  while (high > low && fits(high)) {
    low = high
    high = Math.min(length, high * 2)
  }
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (fits(mid)) low = mid
    else high = mid
  }
  return low
}
