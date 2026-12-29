import { Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { WorkspacePath } from "../schema/index.ts"

/** Why an agent's refinements of traits could not be used. */
export type RefinementErrorReason = typeof RefinementErrorReason.Type
export const RefinementErrorReason = S.TaggedUnion({
  TraitDefinitionsChanged: {},
  InvalidRefinements: { cause: S.instanceOf(S.SchemaError) },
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
      InvalidRefinements: (invalidRefinements) =>
        `Expected a JSON array of trait refinements with a reason for each change. ${invalidRefinements.cause.message}`,
      UnexpectedRefinement: (unexpectedRefinement) =>
        `Unexpected refinement for ${unexpectedRefinement.trait}. Only clarify uncertain wording once.`
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
