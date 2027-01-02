import * as S from "effect/Schema"
import * as String from "effect/String"

import { FilePin, Input, Offset, OffsetRange, Position, type PositionRange } from "../schema/index.ts"

/** A nonempty part of an input file, or the whole file when no range is given. */
export type Segment = typeof Segment.Type
export const Segment = S.Struct({
  input: Input,
  /** Omitted when the segment covers the whole file. */
  offsets: OffsetRange.OffsetRange.annotateKey({ description: "Omitted when the segment covers the whole file." }).pipe(
    S.optionalKey
  )
})
  .annotate({ description: "A nonempty part of an input file, or the whole file when no range is given." })
  .check(
    S.makeFilter(
      ({ input, offsets }) =>
        offsets === undefined || (offsets.start < offsets.end && offsets.end <= input.content.length),
      {
        identifier: "SegmentWithinInput",
        title: "Segment within input",
        description: "A segment's offsets are nonempty and lie within its input.",
        message: "A segment range must be nonempty and within the input."
      }
    )
  )

export const fromInput = (input: Input, offsets: OffsetRange.OffsetRange): Segment =>
  offsets.start === 0 && offsets.end === input.content.length ? { input } : { input, offsets }

export const range = (segment: Segment): OffsetRange.OffsetRange =>
  segment.offsets ?? { start: Offset.make(0), end: Offset.make(segment.input.content.length) }

export const content = ({ input, offsets }: Segment) =>
  offsets === undefined ? input.content : String.slice(input.content, offsets.start, offsets.end)

/** Identifies a segment by its file's path and its own text, wherever in the file the text is. */
export const pin = (segment: Segment) => FilePin.fromInput({ path: segment.input.path, content: content(segment) })

export const location = ({ input, offsets }: Segment): PositionRange.PositionRange | undefined => {
  if (offsets === undefined) {
    return undefined
  }
  const positionAt = positionLookups.getOrInsertComputed(input, (source) => Position.fromOffset(source.content))
  return { start: positionAt(offsets.start), end: positionAt(offsets.end) }
}

const positionLookups = new WeakMap<Input, Position.PositionLookup>()
