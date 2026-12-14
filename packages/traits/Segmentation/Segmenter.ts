import { Schema as S, Context, type Stream, Cause } from "effect"
import { CliError } from "effect/cli"

import type { Input } from "../Input.ts"
import type { Segment } from "./Segment.ts"

export class Segmenter extends Context.Service<
  Segmenter,
  {
    readonly segment: (input: Input) => Stream.Stream<Segment, SegmentError>
  }
>()("traits/Segmentation/Segmenter") {}

export class SegmentError extends S.TaggedError<SegmentError>()("SegmentError", {
  path: S.String,
  cause: S.Defect()
}) {
  override get message() {
    return `${this.path} could not be segmented.`
  }
  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
