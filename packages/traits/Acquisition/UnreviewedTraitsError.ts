import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import { pipe } from "effect/Function"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"

/** What has to be done about the trait files from outside the project that are not settled, one sentence for each kind there is. */
export const unreviewed = ({
  pending,
  unreadable,
  removed
}: {
  readonly pending: ReadonlyArray<WorkspacePath>
  readonly unreadable: ReadonlyArray<WorkspacePath>
  readonly removed: ReadonlyArray<WorkspacePath>
}) => [
  ...(Array.isReadonlyArrayNonEmpty(pending)
    ? [
        `Traits from outside the project await review: ${Array.join(pending, ", ")}. Ask your agent to review acquired traits, or rule on each with traits acquired enable or disable, and commit traits-lock.json.`
      ]
    : []),
  ...(Array.isReadonlyArrayNonEmpty(unreadable)
    ? [
        `Traits from outside the project cannot be read: ${Array.join(unreadable, ", ")}. Fetch the submodule or install the package they come from, or remove them from traits-lock.json.`
      ]
    : []),
  ...(Array.isReadonlyArrayNonEmpty(removed)
    ? [
        `traits-lock.json holds rulings that no longer apply, about traits that are gone or are now the project's own: ${Array.join(removed, ", ")}. Remove them from traits-lock.json, or ask your agent to review acquired traits, which drops them, and commit traits-lock.json.`
      ]
    : [])
]

/** A check that must not run with unreviewed traits found some: trait files from outside the project that await review, cannot be read or have rulings that no longer apply. */
export class UnreviewedTraitsError extends S.TaggedError<UnreviewedTraitsError, { readonly brand: unique symbol }>()(
  "UnreviewedTraitsError",
  {
    pending: S.Array(WorkspacePath).annotateKey({
      description: "The trait files whose current definitions have no ruling."
    }),
    unreadable: S.Array(WorkspacePath).annotateKey({
      description: "The trait files that do not parse as traits or are missing along with the place they came from."
    }),
    removed: S.Array(WorkspacePath).annotateKey({
      description:
        "The trait files whose rulings no longer apply: those gone from a place that is still there, and those that are now the project's own."
    })
  }
) {
  override get message() {
    return pipe(this, unreviewed, Array.join(" "))
  }

  override get [CliError.userMessage]() {
    return this.message
  }

  override readonly [Runtime.errorExitCode] = 3
}
