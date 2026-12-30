import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Equal from "effect/Equal"

import * as Check from "../../Check/index.ts"
import { type ModelReference, sameModelReference } from "../../Provider/index.ts"
import { TelemetryConstants } from "../../Telemetry/index.ts"
import type { DismissalProposal } from "./DismissalProposal.ts"
import { save } from "./save.ts"

export const accept = Effect.fn("Review.acceptDismissals")(
  function* ({
    model,
    proposals,
    current
  }: {
    readonly model: ModelReference
    readonly proposals: ReadonlyArray<DismissalProposal>
    readonly current: Check.CheckResult
  }) {
    if (Array.isReadonlyArrayEmpty(proposals) || !sameModelReference(model, current.context.model)) {
      return []
    }
    const eligible = Check.dismissible(current)
    const candidates = Array.filter(proposals, ({ dismissal }) => {
      const target = eligible(dismissal.file.path, dismissal.trait.path)
      return (
        target !== undefined &&
        target.file.digest === dismissal.file.digest &&
        Equal.equals(target.trait, dismissal.trait)
      )
    })
    if (Array.isReadonlyArrayEmpty(candidates)) {
      return []
    }
    return yield* save({ model, threshold: current.context.threshold, proposals: candidates })
  },
  (effect, args) =>
    Effect.tap(effect, (accepted) =>
      Effect.annotateCurrentSpan({
        [TelemetryConstants.TraitsDismissalsAccepted]: accepted.length,
        [TelemetryConstants.TraitsDismissalsRejected]: args.proposals.length - accepted.length
      })
    )
)
