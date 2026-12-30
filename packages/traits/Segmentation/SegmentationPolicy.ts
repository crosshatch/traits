import * as Context from "effect/Context"

export class SegmentationPolicy extends Context.Reference<{
  readonly maxTokens: number
  readonly overlapTokens: number
}>("traits/Segmentation/SegmentationPolicy", {
  defaultValue: () => ({ maxTokens: 4000, overlapTokens: 128 })
}) {}
