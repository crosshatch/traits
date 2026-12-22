import { Array, Effect, Iterable, Result, Schema as S } from "effect"

import * as AssessmentStore from "../AssessmentStore.ts"
import * as Input from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import type * as Hash from "../schema/Digest.ts"
import { Reason } from "../schema/Reason.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { Findings } from "./Findings.ts"

export type DismissInput = typeof DismissInput.Type
export const DismissInput = S.Struct({
  dismissals: S.NonEmptyArray(S.Struct({ id: Report.FindingId, reason: Reason }))
})

export type RejectionReason = typeof RejectionReason.Type
export const RejectionReason = S.Literals(["Stale", "Duplicate", "NotDismissible", "Unreadable"])

export const dismiss = Effect.fn("Review.dismiss")(function* ({ dismissals }: DismissInput) {
  const findings = yield* Findings
  const reasons = new Map<Report.FindingId, RejectionReason>()
  const groups = Map.groupBy(dismissals, ({ id }) => id)
  const publishedModel = findings.snapshot()?.evaluationContext.model
  const items = Array.flatMap(Array.fromIterable(groups), ([id, entries]) => {
    // Preserve request order. A finding is stale unless saved or rejected for a more specific reason.
    reasons.set(id, entries.length > 1 ? "Duplicate" : "Stale")
    const versioned = findings.resolve(id)
    const [entry] = entries
    if (versioned === undefined || entry === undefined || entries.length !== 1) return []
    if (versioned === "NotDismissible") {
      reasons.set(id, versioned)
      return []
    }
    return [{ id, dismissal: Report.pinDismissal(versioned, entry.reason) }]
  })
  const accepted: Array<Report.FindingId> = []
  if (items.length > 0) {
    yield* Effect.gen(function* () {
      const config = yield* TraitsConfig.CurrentTraitsConfig
      const model = config.models.decision
      if (publishedModel === undefined || !TraitsConfig.sameDecisionModel(publishedModel, model)) return
      const inputs = yield* Input.InputResolver
      const traits = yield* Trait.TraitResolver
      const selected = yield* inputs.paths
      const resolved = yield* traits.traits
      const paths = new Set(selected)
      const versions = new Map(Array.map(resolved, ({ file }) => [file.path, file.digest] as const))
      const digests = new Map<Input.FilePin["path"], Result.Result<Hash.Digest, Input.InputResolutionError>>()
      const candidates: typeof items = []
      for (const item of items) {
        const { file, trait } = item.dismissal
        const { path } = file
        if (!paths.has(path) || versions.get(trait.path) !== trait.digest) continue
        let current = digests.get(path)
        if (current === undefined) {
          const input = yield* Effect.result(inputs.read(path))
          if (Result.isFailure(input)) current = Result.fail(input.failure)
          else {
            const { digest } = yield* Input.pin(input.success)
            current = Result.succeed(digest)
          }
          digests.set(path, current)
        }
        if (Result.isFailure(current)) reasons.set(item.id, "Unreadable")
        else if (current.success === file.digest) candidates.push(item)
      }
      if (candidates.length === 0) return
      const store = yield* AssessmentStore.AssessmentStore
      const saved = yield* store.dismiss(model, config.threshold, candidates)
      for (const { id } of saved) {
        accepted.push(id)
        reasons.delete(id)
      }
      findings.dismiss(new Map(Array.map(saved, ({ id, dismissal }) => [id, dismissal.value.reason] as const)))
    }).pipe(
      Effect.provide([Input.layerFromFs, Trait.layerFromFs]),
      Effect.provide(TraitsConfig.layer),
      Effect.withSpan("Review.saveDismissals")
    )
  }
  return {
    accepted,
    rejected: Array.fromIterable(Iterable.map(reasons, ([id, reason]) => ({ id, reason })))
  }
})
