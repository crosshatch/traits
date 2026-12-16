import type { Input } from "../Input.ts"
import type { SegmentStream } from "./SegmentStream/SegmentStream.ts"

export type SegmentStreamFactory = (input: Input) => SegmentStream
