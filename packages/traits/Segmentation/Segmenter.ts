import { Context } from "effect"

import type { SegmentStreamFactory } from "./SegmentStreamFactory.ts"

export class Segmenter extends Context.Service<
  Segmenter,
  {
    readonly segment: SegmentStreamFactory
  }
>()("traits/Segmentation/Segmenter") {}
