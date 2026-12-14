import type { Stream } from "effect"

import type { ResolveInputError } from "../InputResolver.ts"
import type { Segment } from "../Segmentation/Segment.ts"
import type { SegmentError } from "../Segmentation/Segmenter.ts"
import type * as Trait from "../Trait.ts"
import type { ResolveTraitError } from "../TraitResolver.ts"
import type { Threshold } from "../util/schema/Threshold.ts"

export interface EvaluatorInput {
  readonly budget: number | undefined
  readonly threshold: Threshold | undefined
  readonly traits: Stream.Stream<Trait.Trait, ResolveTraitError>
  readonly segments: Stream.Stream<Segment, ResolveInputError | SegmentError>
}
