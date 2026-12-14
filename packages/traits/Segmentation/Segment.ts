import { Schema as S } from "effect"

import { Input } from "../Input.ts"
import { Location } from "../util/schema/Location.ts"

export type Segment = typeof Segment.Type
export const Segment = S.Struct({
  input: Input,
  /** Omitted when the segment covers the whole file. */
  location: S.optionalKey(Location)
})
