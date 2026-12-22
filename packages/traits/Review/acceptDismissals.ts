import { Array, Effect, Equal } from "effect"

import { AssessmentStore } from "../AssessmentStore.ts"
import * as Evaluation from "../Evaluation/index.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { sameDecisionModel, type DecisionModel } from "../TraitsConfig/index.ts"
import type { Proposal } from "./dismissalsFromReply.ts"

export const acceptDismissals = Effect.fn("Review.acceptDismissals")(
  function* ({
    model,
    proposals,
    current
  }: {
    readonly model: DecisionModel
    readonly proposals: ReadonlyArray<Proposal>
    readonly current: Evaluation.Evaluation
  }) {
    if (proposals.length === 0 || !sameDecisionModel(model, current.model)) return []
    const eligible = Evaluation.dismissible(current)
    const candidates = Array.filter(proposals, ({ dismissal: { file, trait } }) => {
      const target = eligible(file.path, trait.path)
      return target !== undefined && target.file.digest === file.digest && Equal.equals(target.trait, trait)
    })
    if (candidates.length === 0) return []
    const store = yield* AssessmentStore
    return yield* store.dismiss({ model, threshold: current.threshold, candidates })
  },
  (effect, { proposals }) =>
    Effect.tap(effect, (accepted) =>
      Effect.annotateCurrentSpan({
        [TelemetryConstants.TraitsDismissalsAccepted]: accepted.length,
        [TelemetryConstants.TraitsDismissalsRejected]: proposals.length - accepted.length
      })
    )
)
