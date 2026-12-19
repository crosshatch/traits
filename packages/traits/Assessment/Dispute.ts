import type { FilePin } from "../Input/FilePin.ts"
import type { PositionRange } from "../schema/PositionRange.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { TraitName } from "../Trait/index.ts"
import type { DisputeReason } from "./DisputeReason.ts"

export interface Dispute {
  readonly path: WorkspacePath
  readonly trait: TraitName
  readonly location?: PositionRange
  readonly reason: typeof DisputeReason.Type
}

export interface PinnedDispute {
  readonly file: FilePin
  readonly trait: FilePin
  readonly dispute: Dispute
}
