import * as Location from "../schema/Location.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { TraitName } from "../Trait/index.ts"
import type { DisputeReason } from "./DisputeReason.ts"

export interface Dispute {
  readonly path: WorkspacePath
  readonly trait: TraitName
  readonly location?: Location.Location
  readonly reason: typeof DisputeReason.Type
}

export const matches = (dispute: Dispute, path: WorkspacePath, trait: TraitName, location?: Location.Location) =>
  dispute.path === path && dispute.trait === trait && Location.equivalence(dispute.location, location)
