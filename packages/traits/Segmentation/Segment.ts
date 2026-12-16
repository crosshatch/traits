import { Schema as S, String } from "effect"

import { Input } from "../Input/index.ts"
import type { Line } from "../schema/Line.ts"
import type { Location } from "../schema/Location.ts"
import { OffsetRange } from "../schema/OffsetRange.ts"
import * as LineIndex from "../util/LineIndex.ts"

export type Segment = typeof Segment.Type
export const Segment = S.Struct({
  input: Input,
  /** Omitted when the segment covers the whole file. */
  offsets: OffsetRange.pipe(S.optionalKey)
}).check(
  S.makeFilter(
    ({ input, offsets }) =>
      offsets === undefined || (offsets.start < offsets.end && offsets.end <= input.content.length),
    { message: "A segment range must be nonempty and within the input." }
  )
)

export const content = ({ input, offsets }: Segment) =>
  offsets === undefined ? input.content : String.slice(input.content, offsets.start, offsets.end)

export const location = ({ input, offsets }: Segment): Location | undefined => {
  if (offsets === undefined) return undefined
  const lineAt = lineIndexes.getOrInsertComputed(input, ({ content }) => LineIndex.make(content))
  return { start: lineAt(offsets.start), end: lineAt(offsets.end - 1) }
}

const lineIndexes = new WeakMap<Input, (offset: number) => Line>()
