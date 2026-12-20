import type { PositionRange } from "../schema/PositionRange.ts"
import type { DismissalReason } from "./DismissalReason.ts"

export interface Dismissal {
  readonly location?: PositionRange
  readonly reason: typeof DismissalReason.Type
}
