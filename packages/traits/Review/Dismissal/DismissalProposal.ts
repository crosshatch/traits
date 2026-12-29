import type { Dismissal, PinnedAssessment } from "../../Assessment/index.ts"
import type { FindingId } from "../../Report/index.ts"

export interface DismissalProposal {
  readonly dismissal: PinnedAssessment<Dismissal>
  readonly findingId: FindingId
}
