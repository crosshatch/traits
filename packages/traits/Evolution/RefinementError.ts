import { Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { WorkspacePath } from "../schema/index.ts"

export type RefinementErrorReason = typeof RefinementErrorReason.Type
export const RefinementErrorReason = S.TaggedUnion({
  TraitDefinitionsChanged: {},
  InvalidRefinements: {},
  UnexpectedRefinement: { trait: WorkspacePath }
})

export class RefinementError extends S.TaggedError<RefinementError, { readonly brand: unique symbol }>()(
  "RefinementError",
  {
    reason: RefinementErrorReason
  }
) {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return RefinementErrorReason.match(this.reason, {
      TraitDefinitionsChanged: () => "Trait definitions changed while preparing refinements. Review the edits.",
      InvalidRefinements: () => "Expected a JSON array of trait refinements with a reason for each change.",
      UnexpectedRefinement: ({ trait }) => `Unexpected refinement for ${trait}. Only clarify uncertain wording once.`
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
