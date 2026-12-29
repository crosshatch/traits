import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"

export const patch: SegmentStreamFactory = (input) => SegmentStream.fromPattern(input, /^(?:diff --git |@@ )/u)
