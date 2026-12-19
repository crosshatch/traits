import { Schema as S, String } from "effect"

import { Input } from "../Input/index.ts"
import { OffsetRange } from "../schema/OffsetRange.ts"
import * as Position from "../schema/Position.ts"
import type { PositionRange } from "../schema/PositionRange.ts"

export type Segment = typeof Segment.Type
export const Segment = S.Struct({
  input: Input,
  /** Omitted when the segment covers the whole file. */
  offsets: OffsetRange.pipe(S.optionalKey)
})
  .annotate({ description: "A nonempty part of an input file, or the whole file when no range is given." })
  .check(
    S.makeFilter(
      ({ input, offsets }) =>
        offsets === undefined || (offsets.start < offsets.end && offsets.end <= input.content.length),
      { message: "A segment range must be nonempty and within the input." }
    )
  )

export const content = ({ input, offsets }: Segment) =>
  offsets === undefined ? input.content : String.slice(input.content, offsets.start, offsets.end)

export const location = ({ input, offsets }: Segment): PositionRange | undefined => {
  if (offsets === undefined) return undefined
  const positionAt = positionLookups.getOrInsertComputed(input, ({ content }) => Position.fromOffset(content))
  return { start: positionAt(offsets.start), end: positionAt(offsets.end) }
}

const positionLookups = new WeakMap<Input, ReturnType<typeof Position.fromOffset>>()
