import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Stream from "effect/Stream"
import * as String from "effect/String"

import { type Input, Offset } from "../../schema/index.ts"
import * as Segment from "../Segment.ts"
import { SegmentationError } from "../SegmentationError.ts"
import { SegmentationPolicy } from "../SegmentationPolicy.ts"
import { TokenCounter } from "../TokenCounter.ts"
import * as Splitter from "./Splitter.ts"

export type SegmentStream = Stream.Stream<Segment.Segment, SegmentationError>

type Boundaries = (fits: (text: string) => Effect.Effect<boolean>) => Effect.Effect<Iterable<number>>

/** Each offset starts a new unit. The first unit always starts at zero. */
export const fromBoundaries = Effect.fnUntraced(function* (input: Input, boundaries: Boundaries) {
  const policy = yield* SegmentationPolicy
  const counter = yield* TokenCounter
  const offsets = yield* boundaries((text) => counter.fits(text, policy.maxTokens))
  return Stream.fromIterable(units(offsets, input.content.length)).pipe(
    Stream.flatMap(Splitter.make({ content: input.content, policy, counter })),
    Stream.mapBoth({
      onError: (offset) =>
        SegmentationError.make({
          path: input.path,
          cause: `The token budget cannot fit the character at offset ${offset}.`
        }),
      onElement: ([start, end]) => Segment.fromInput(input, { start: Offset.make(start), end: Offset.make(end) })
    })
  )
}, Stream.unwrap)

export const fromInput = (input: Input) => fromBoundaries(input, () => Effect.succeed([]))

export const fromLines = (input: Input, matches: (line: string, index: number) => boolean) =>
  fromBoundaries(input, () =>
    Effect.sync(function* () {
      let offset = 0
      let index = 0
      for (const line of String.linesWithSeparators(input.content)) {
        if (matches(String.replace(line, /(?:\r\n?|\n)$/u, ""), index++)) {
          yield offset
        }
        offset += line.length
      }
    })
  )

export const fromPattern = (input: Input, pattern: RegExp) => fromLines(input, (line) => pattern.test(line))

/** Joins consecutive segments that do not overlap for as long as they fit the token budget together. */
export const pack = Effect.fnUntraced(function* (segments: SegmentStream) {
  const { maxTokens } = yield* SegmentationPolicy
  const counter = yield* TokenCounter
  return segments.pipe(
    Stream.mapAccumEffect(
      Option.none<Segment.Segment>,
      Effect.fnUntraced(function* (packed, next) {
        if (Option.isNone(packed)) {
          return [Option.some(next), []]
        }
        const { input } = next
        const { start, end } = Segment.range(packed.value)
        const following = Segment.range(next)
        return end === following.start &&
          (yield* counter.fits(String.slice(input.content, start, following.end), maxTokens))
          ? [Option.some(Segment.fromInput(input, { start, end: following.end })), []]
          : [Option.some(next), [packed.value]]
      }),
      { onHalt: Option.toArray }
    )
  )
}, Stream.unwrap)

/** The ranges between the boundaries, leaving out those that do not advance. */
function* units(boundaries: Iterable<number>, length: number): Generator<Splitter.Range> {
  let start = 0
  for (const next of boundaries) {
    if (next > start && next < length) {
      yield [start, next]
      start = next
    }
  }
  yield [start, length]
}
