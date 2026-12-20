import type { FilePin } from "../Input/FilePin.ts"
import type { PositionRange } from "../schema/PositionRange.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { TraitName } from "../Trait/index.ts"
import type { DismissalReason } from "./DismissalReason.ts"

export interface Dismissal {
  readonly path: WorkspacePath
  readonly trait: TraitName
  readonly location?: PositionRange
  readonly reason: typeof DismissalReason.Type
}

export interface PinnedDismissal {
  readonly file: FilePin
  readonly trait: FilePin
  readonly dismissal: Dismissal
}
