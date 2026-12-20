import type { PositionRange } from "../schema/PositionRange.ts"
import type { Reason } from "../schema/Reason.ts"

export interface Dismissal {
  readonly location?: PositionRange
  readonly reason: Reason
}
