import { Schema as S } from "effect"

import { Location } from "../../schema/Location.ts"
import { WorkspacePath } from "../../schema/WorkspacePath.ts"
import * as Segment from "../../Segmentation/Segment.ts"

/** An excerpt put to the model: a whole file, or the lines of it that one segment covers. */
export type Source = typeof Source.Type
export const Source = S.Struct({
  path: WorkspacePath,
  /** Omitted when the excerpt is the whole file. */
  location: Location.pipe(S.optionalKey),
  text: S.String
})

export const fromSegment = (segment: Segment.Segment): Source => {
  const location = Segment.location(segment)
  return {
    path: segment.input.path,
    ...(location !== undefined && { location }),
    text: Segment.content(segment)
  }
}
