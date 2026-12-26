import { Effect, pipe, Schema as S } from "effect"

import { EvolveInput } from "../Evolution/index.ts"
import { Reason, WorkspacePath } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { TensionResolutionError, TensionResolutionErrorReason } from "./TensionResolutionError.ts"

const PairReview = S.Struct({
  decision: S.Literals(["dismiss", "defer"]),
  first: WorkspacePath,
  second: WorkspacePath,
  reason: Reason
})

export const Resolution = S.Array(S.Union([EvolveInput, PairReview]))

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
