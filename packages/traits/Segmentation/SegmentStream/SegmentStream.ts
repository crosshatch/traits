import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"
import * as String from "effect/String"

import { type Input, Offset } from "../../schema/index.ts"
import * as Segment from "../Segment.ts"
import { SegmentationError } from "../SegmentationError.ts"
import { SegmentationPolicy } from "../SegmentationPolicy.ts"
import { TokenCounter } from "../TokenCounter.ts"
import * as Splitter from "./Splitter.ts"

export type SegmentStream = Stream.Stream<Segment.Segment, SegmentationError>

type Boundaries = (fits: (text: string) => boolean) => Iterable<number>

/** Each offset starts a new unit. The first unit always starts at zero. */
export const fromBoundaries = Effect.fnUntraced(function* (input: Input, boundaries: Boundaries) {
  const policy = yield* SegmentationPolicy
  const counter = yield* yield* TokenCounter
  return Stream.fromIteratorSucceed(
    segments({
      input,
      boundaries: boundaries((text) => counter.fits(text, policy.maxTokens)),
      split: Splitter.make({ content: input.content, policy, counter })
    }),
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
  const { maxTokens } = yield* SegmentationPolicy
  const counter = yield* yield* TokenCounter
  return segments.pipe(
    Stream.mapAccum(
      Option.none<Segment.Segment>,
      (packed, next) => {
        if (Option.isNone(packed)) {
          return [Option.some(next), []]
        }
        const { input } = next
        const { start, end } = Segment.range(packed.value)
        const following = Segment.range(next)
        return end === following.start && counter.fits(String.slice(input.content, start, following.end), maxTokens)
          ? [Option.some(Segment.fromInput(input, { start, end: following.end })), []]
          : [Option.some(next), [packed.value]]
      },
      { onHalt: Option.toArray }
    )
  )
}, Stream.unwrap)

function* segments({
  input,
  boundaries,
  split
}: {
  readonly input: Input
  readonly boundaries: Iterable<number>
  readonly split: Splitter.Splitter
}): Generator<Result.Result<Segment.Segment, SegmentationError>> {
  const { length } = input.content

  function* emit(from: number, to: number): Generator<Result.Result<Segment.Segment, SegmentationError>> {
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
      yield Result.succeed(Segment.fromInput(input, { start: Offset.make(start), end: Offset.make(end) }))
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
