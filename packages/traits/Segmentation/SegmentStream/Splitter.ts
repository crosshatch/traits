import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Stream from "effect/Stream"
import * as String from "effect/String"

import { largestFitting } from "../../util/largestFitting.ts"
import { splitsPair } from "../../util/splitsPair.ts"
import type { SegmentationPolicy } from "../SegmentationPolicy.ts"
import type { TokenCounter } from "../TokenCounter.ts"

export type Range = readonly [start: number, end: number]

/** Splits a range of `content` into ranges that fit the token budget: the whole range when it fits, otherwise overlapping windows. Fails with the offset of the first character too large to fit alone. */
export type Splitter = (range: Range) => Stream.Stream<Range, number>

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

  // Each window is measured only when it is pulled, so even a single enormous unit can be consumed lazily.
  return ([start, end]) =>
    Stream.paginate(
      { from: start, previousEnd: start },
      Effect.fnUntraced(function* ({ from, previousEnd }) {
        const size = yield* windowSize(from, end)
        if (from === start && size === end - start) {
          return [[[start, end]], Option.none()]
        }
        let stop = from + size
        if (splitsPair(content, stop)) {
          stop--
        }
        if (stop <= previousEnd) {
          return from === previousEnd ? yield* Effect.fail(from) : [[], Option.some({ from: previousEnd, previousEnd })]
        }
        if (stop < end) {
          // Prefer a nearby line break without sacrificing more than an eighth of the window.
          const tail = String.slice(content, stop - Math.floor(size / 8), stop)
          const afterBreak = /\n(?<rest>[^\n]*)$/u.exec(tail)?.groups?.rest
          if (
            afterBreak !== undefined &&
            stop - afterBreak.length > previousEnd &&
            (yield* counter.fits(String.slice(content, from, stop - afterBreak.length), policy.maxTokens))
          ) {
            stop -= afterBreak.length
          }
        }
        if (stop === end) {
          return [[[from, stop]], Option.none()]
        }
        const windowEnd = stop
        const overlap = yield* largestFitting({
          length: windowEnd - from - 1,
          limit: policy.overlapTokens,
          fits: (n) => {
            const at = windowEnd - n
            return counter.fits(
              String.slice(content, splitsPair(content, at) ? at + 1 : at, windowEnd),
              policy.overlapTokens
            )
          }
        })
        const next = windowEnd - overlap
        return [
          [[from, windowEnd]],
          Option.some({ from: splitsPair(content, next) ? next + 1 : next, previousEnd: windowEnd })
        ]
      })
    )
}
