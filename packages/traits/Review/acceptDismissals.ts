import { Array, Effect, Equal } from "effect"

import type { PinnedDismissal } from "../Assessment/Dismissal.ts"
import { AssessmentStore } from "../AssessmentStore.ts"
import * as Evaluation from "../Evaluation/index.ts"
import { sameDecisionModel, type DecisionModel } from "../TraitsConfig/index.ts"

export const acceptDismissals = Effect.fn("Review.acceptDismissals")(function* (
  model: DecisionModel,
  dismissals: ReadonlyArray<PinnedDismissal>,
  current: Evaluation.Evaluation
) {
  if (dismissals.length === 0 || !sameDecisionModel(model, current.model)) return []
  const eligible = Evaluation.dismissible(current)
  const candidates = Array.filter(dismissals, ({ file, trait, dismissal }) => {
    const target = eligible(file.path, dismissal.trait)
    return target !== undefined && target.file.digest === file.digest && Equal.equals(target.trait, trait)
  })
  if (candidates.length === 0) return []
  const store = yield* AssessmentStore
  const saved = yield* store.dismiss(model, current.threshold, candidates)
  return Array.map(saved, ({ dismissal }) => dismissal)
})
