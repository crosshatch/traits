import * as Result from "effect/Result"
import * as String from "effect/String"

import { largestFitting } from "../../util/largestFitting.ts"
import { splitsPair } from "../../util/splitsPair.ts"
import type { SegmentationPolicy } from "../SegmentationPolicy.ts"
import type { TokenCounter } from "../TokenCounter.ts"

type Range = readonly [start: number, end: number]

/** Splits a range of `content` into ranges that fit the token budget: the whole range when it fits, otherwise overlapping windows. Fails with the offset of the first character too large to fit alone, then stops. */
export type Splitter = (start: number, end: number) => Generator<Result.Result<Range, number>>

export const make = ({
  content,
  policy,
  counter
}: {
  readonly content: string
  readonly policy: typeof SegmentationPolicy.Service
  readonly counter: typeof TokenCounter.Service
}): Splitter => {
  const windowSize = (start: number, end: number) =>
    largestFitting({
      length: end - start,
      limit: policy.maxTokens,
      fits: (n) => {
        const to = start + n
        return counter.fits(String.slice(content, start, splitsPair(content, to) ? to - 1 : to), policy.maxTokens)
      }
    })

  return function* (start: number, end: number): Generator<Result.Result<Range, number>> {
    // Probe incrementally so even a single enormous unit can be consumed lazily.
    const size = windowSize(start, end)
    if (size === end - start) {
      yield Result.succeed([start, end])
    } else {
      yield* windows({ start, end, firstSize: size })
    }
  }

  function* windows({
    start,
    end,
    firstSize
  }: {
    readonly start: number
    readonly end: number
    readonly firstSize: number
  }): Generator<Result.Result<Range, number>> {
    let cursor = start
    let previousEnd = start
    while (cursor < end) {
      const from = cursor
      const size = from === start ? firstSize : windowSize(from, end)
      let stop = from + size
      if (splitsPair(content, stop)) {
        stop--
      }
      if (stop <= previousEnd) {
        if (from === previousEnd) {
          yield Result.fail(from)
          return
        }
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
          counter.fits(String.slice(content, from, stop - afterBreak.length), policy.maxTokens)
        ) {
          stop -= afterBreak.length
        }
      }
      yield Result.succeed([from, stop])
      if (stop === end) {
        return
      }
      previousEnd = stop
      const overlap = largestFitting({
        length: stop - from - 1,
        limit: policy.overlapTokens,
        fits: (n) => {
          const at = stop - n
          return counter.fits(String.slice(content, splitsPair(content, at) ? at + 1 : at, stop), policy.overlapTokens)
        }
      })
      cursor = stop - overlap
      if (splitsPair(content, cursor)) {
        cursor++
      }
    }
  }
}
