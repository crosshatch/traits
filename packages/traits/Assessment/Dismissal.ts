import type { PositionRange, Reason } from "../schema/index.ts"

export interface Dismissal {
  readonly location?: PositionRange.PositionRange
  readonly reason: Reason
}
