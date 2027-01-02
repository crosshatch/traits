import * as Context from "effect/Context"

import type { SegmentStreamFactory } from "./SegmentStreamFactory.ts"

export class Segmenter extends Context.Service<
  Segmenter,
  {
    /** Bump when boundaries change. Omit for segmenters without a stable cache key. */
    readonly cacheVersion?: number
    /** Splits an input into the segments that are assessed separately. */
    readonly segment: SegmentStreamFactory
  }
>()("traits/Segmentation/Segmenter") {}
