import { Effect, pipe, Schema as S } from "effect"

import { TraitReplacement } from "../Evolution/index.ts"
import { Reason, WorkspacePath } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { TensionResolutionError, TensionResolutionErrorReason } from "./TensionResolutionError.ts"

export const ResolutionAction = S.TaggedUnion({
  Replace: {
    before: S.NonEmptyArray(WorkspacePath),
    after: S.NonEmptyArray(TraitReplacement)
  },
  Review: {
    decision: S.Literals(["dismiss", "defer"]),
    first: WorkspacePath,
    second: WorkspacePath
  }
})

export const Resolution = S.Array(
  S.Struct({
    action: ResolutionAction,
    reason: Reason.annotateKey({
      description: "The evidence and rationale for the proposed change, dismissal or deferral."
    })
  })
)

// Only strip prose outside a single array. Never extract a nested change from a malformed object.
export const decode = (reply: string) => {
  const array = /^[^[\]{}]*(?<array>\[[\s\S]*\])[^[\]{}]*$/u.exec(reply)?.groups?.array
  return pipe(
    array ?? reply,
    JsonString.decode(Resolution),
    Effect.mapError((cause) =>
      TensionResolutionError.make({ reason: TensionResolutionErrorReason.cases.InvalidChanges.make({ cause }) })
    )
  )
}
