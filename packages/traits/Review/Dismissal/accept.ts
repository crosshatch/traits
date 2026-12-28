import { Array, Effect, Equal } from "effect"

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
    const candidates = Array.filter(proposals, ({ dismissal: { file, trait } }) => {
      const target = eligible(file.path, trait.path)
      return target !== undefined && target.file.digest === file.digest && Equal.equals(target.trait, trait)
    })
    if (Array.isReadonlyArrayEmpty(candidates)) {
      return []
    }
    return yield* save({ model, threshold: current.context.threshold, proposals: candidates })
  },
  (effect, { proposals }) =>
    Effect.tap(effect, (accepted) =>
      Effect.annotateCurrentSpan({
        [TelemetryConstants.TraitsDismissalsAccepted]: accepted.length,
        [TelemetryConstants.TraitsDismissalsRejected]: proposals.length - accepted.length
      })
    )
)
