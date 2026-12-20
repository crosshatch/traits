import { Array, Effect, Equal } from "effect"

import type { Dismissal, PinnedAssessment } from "../Assessment/index.ts"
import { AssessmentStore } from "../AssessmentStore.ts"
import * as Evaluation from "../Evaluation/index.ts"
import { sameDecisionModel, type DecisionModel } from "../TraitsConfig/index.ts"

export const acceptDismissals = Effect.fn("Review.acceptDismissals")(function* (
  model: DecisionModel,
  dismissals: ReadonlyArray<PinnedAssessment<Dismissal>>,
  current: Evaluation.Evaluation
) {
  if (dismissals.length === 0 || !sameDecisionModel(model, current.model)) return []
  const eligible = Evaluation.dismissible(current, ({ file }) => file.path)
  const candidates = Array.filter(dismissals, ({ file, trait }) => {
    const target = eligible(file.path, trait.path)
    return target !== undefined && target.file.digest === file.digest && Equal.equals(target.trait, trait)
  })
  if (candidates.length === 0) return []
  const store = yield* AssessmentStore
  return yield* store.dismiss(model, current.threshold, candidates)
})
