import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"

export const ini: SegmentStreamFactory = (input) => SegmentStream.fromPattern(input, /^\s*\[/u)
