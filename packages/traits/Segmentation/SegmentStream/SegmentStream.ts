import { Effect, Option, Result, Stream, String } from "effect"

import type { Input } from "../../Input/index.ts"
import { Offset, type OffsetRange } from "../../schema/index.ts"
import type { Segment } from "../Segment.ts"
import { SegmentationError } from "../SegmentationError.ts"
import { SegmentationPolicy } from "../SegmentationPolicy.ts"
import { TokenCounter } from "../TokenCounter.ts"
import * as Splitter from "./Splitter.ts"

export type SegmentStream = Stream.Stream<Segment, SegmentationError>

type Boundaries = (fits: (text: string) => boolean) => Iterable<number>

/** Each offset starts a new unit. The first unit always starts at zero. */
export const fromBoundaries = Effect.fnUntraced(function* (input: Input, boundaries: Boundaries) {
  const policy = yield* SegmentationPolicy
  const counter = yield* TokenCounter
  const offsets = boundaries((text) => counter.fits(text, policy.maxTokens))
  return Stream.fromIteratorSucceed(
    segments({ input, boundaries: offsets, split: Splitter.make({ content: input.content, policy, counter }) }),
    1
  ).pipe(Stream.mapEffect(Effect.fromResult))
}, Stream.unwrap)

export const fromInput = (input: Input) => fromBoundaries(input, () => [])

export const fromLines = (input: Input, matches: (line: string, index: number) => boolean) =>
  fromBoundaries(input, function* () {
    let offset = 0
    let index = 0
    for (const line of String.linesWithSeparators(input.content)) {
      if (matches(String.replace(line, /(?:\r\n?|\n)$/u, ""), index++)) {
        yield offset
      }
      offset += line.length
    }
  })

export const fromPattern = (input: Input, pattern: RegExp) => fromLines(input, (line) => pattern.test(line))

/** Joins consecutive segments that do not overlap for as long as they fit the token budget together. */
export const pack = Effect.fnUntraced(function* (segments: SegmentStream) {
  const policy = yield* SegmentationPolicy
  const counter = yield* TokenCounter
  return segments.pipe(
    Stream.mapAccum(
      Option.none<Segment>,
      (packed, next) => {
        if (Option.isNone(packed)) {
          return [Option.some(next), []]
        }
        const { input } = next
        const { start, end } = range(packed.value)
        const following = range(next)
        return end === following.start &&
          counter.fits(String.slice(input.content, start, following.end), policy.maxTokens)
          ? [Option.some(between(input, { start, end: following.end })), []]
          : [Option.some(next), [packed.value]]
      },
      { onHalt: Option.toArray }
    )
  )
}, Stream.unwrap)

const range = ({ input, offsets }: Segment): OffsetRange.OffsetRange =>
  offsets ?? { start: Offset.make(0), end: Offset.make(input.content.length) }

const between = (input: Input, offsets: OffsetRange.OffsetRange): Segment =>
  offsets.start === 0 && offsets.end === input.content.length ? { input } : { input, offsets }

function* segments({
  input,
  boundaries,
  split
}: {
  readonly input: Input
  readonly boundaries: Iterable<number>
  readonly split: Splitter.Splitter
}): Generator<Result.Result<Segment, SegmentationError>> {
  const { length } = input.content

  function* emit(from: number, to: number): Generator<Result.Result<Segment, SegmentationError>> {
    for (const piece of split(from, to)) {
      if (Result.isFailure(piece)) {
        yield Result.fail(
          SegmentationError.make({
            path: input.path,
            cause: `The token budget cannot fit the character at offset ${piece.failure}.`
          })
        )
        return
      }
      const [start, end] = piece.success
      yield Result.succeed(between(input, { start: Offset.make(start), end: Offset.make(end) }))
    }
  }

  let start = 0
  for (const next of boundaries) {
    if (next <= start || next >= length) {
      continue
    }
    yield* emit(start, next)
    start = next
  }
  yield* emit(start, length)
}
