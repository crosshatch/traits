import type { Stream } from "effect"

import type { ResolveInputError } from "../InputResolver.ts"
import type { Threshold } from "../schema/Threshold.ts"
import type { Segment } from "../Segmentation/Segment.ts"
import type { SegmentError } from "../Segmentation/SegmentError.ts"
import type * as Trait from "../Trait.ts"
import type { ResolveTraitError } from "../TraitResolver.ts"
import type { AgentConfig } from "../TraitsConfig/AgentConfig.ts"

export interface EvaluatorInput {
  readonly agent: AgentConfig | undefined
  readonly fix: boolean
  readonly budget: number | undefined
  readonly threshold: Threshold | undefined
  readonly traits: Stream.Stream<Trait.Trait, ResolveTraitError>
  readonly segments: Stream.Stream<Segment, ResolveInputError | SegmentError>
}
