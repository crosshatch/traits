import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"

export const html: SegmentStreamFactory = (input) =>
  SegmentStream.fromPattern(
    input,
    /^\s*<(?:head|body|header|footer|main|article|section|nav|script|style|g|defs|path)\b/iu
  )
