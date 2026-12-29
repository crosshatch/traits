import type { Input } from "../schema/index.ts"
import type { SegmentStream } from "./SegmentStream/SegmentStream.ts"

export type SegmentStreamFactory = (input: Input) => SegmentStream
