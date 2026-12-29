import { Array, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { EvolutionError } from "../Evolution/index.ts"
import { WorkspacePath } from "../schema/index.ts"

/** Why an agent's changes to resolve tensions could not be applied. */
export type TensionResolutionErrorReason = typeof TensionResolutionErrorReason.Type
export const TensionResolutionErrorReason = S.TaggedUnion({
  TraitDefinitionsChanged: {},
  InvalidChanges: { cause: S.instanceOf(S.SchemaError) },
  UnexpectedChange: {},
  ChangeFailed: {
    cause: EvolutionError,
    applied: S.Array(WorkspacePath).annotateKey({ description: "The trait files replaced before the failure." })
  }
})

export class TensionResolutionError extends S.TaggedError<TensionResolutionError, { readonly brand: unique symbol }>()(
  "TensionResolutionError",
  {
    reason: TensionResolutionErrorReason
  }
) {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return TensionResolutionErrorReason.match(this.reason, {
      TraitDefinitionsChanged: () => "Trait definitions changed while preparing resolutions. Review the edits.",
      InvalidChanges: (invalidChanges) =>
        `Expected one JSON array of trait changes or pair reviews, each with a reason. ${invalidChanges.cause.message}`,
      UnexpectedChange: () =>
        "Invalid resolution. Change each trait at most once within its group. Review only reported pairs once, and never dismiss changed or identical claims.",
      ChangeFailed: ({ cause, applied }) =>
        `A proposed change could not be applied. ${cause.message} ${
          Array.isReadonlyArrayNonEmpty(applied)
            ? `The changes before it were applied and replaced ${Array.join(applied, ", ")}. Review the edits.`
            : "No trait was changed."
        }`
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
