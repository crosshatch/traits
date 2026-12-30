import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Iterable from "effect/Iterable"
import * as Result from "effect/Result"
import * as S from "effect/Schema"

import * as Input from "../../Input/index.ts"
import { sameModelReference } from "../../Provider/index.ts"
import * as Report from "../../Report/index.ts"
import { type Digest, FilePin, Reason, type WorkspacePath } from "../../schema/index.ts"
import * as Trait from "../../Trait/index.ts"
import * as TraitsConfig from "../../TraitsConfig/index.ts"
import * as TraitsLock from "../../TraitsLock/index.ts"
import { Findings } from "../Findings.ts"
import type { DismissalProposal } from "./DismissalProposal.ts"
import { save } from "./save.ts"

/** Findings to dismiss as false positives, each with its reason. */
export type SubmitInput = typeof SubmitInput.Type
export const SubmitInput = S.Struct({
  dismissals: S.NonEmptyArray(
    S.Struct({
      id: Report.FindingId.annotateKey({ description: "The metadata.id of a suspicion in the latest check report." }),
      reason: Reason.annotateKey({
        description: "Concrete evidence that nothing in the finding's location violates the trait."
      })
    }).annotate({ identifier: "FindingDismissal" })
  ).annotateKey({ description: "The findings to dismiss, each ID given once." })
})

/** Why a submitted dismissal was not accepted. */
export type RejectionReason = typeof RejectionReason.Type
export const RejectionReason = S.Literals(["Stale", "Duplicate", "NotDismissible", "Unreadable"])

export const submit = Effect.fn("Review.dismiss")(function* ({ dismissals }: SubmitInput) {
  const findings = yield* Findings
  const reasons = new Map<Report.FindingId, RejectionReason>()
  const duplicated = new Set(
    Array.flatMap(Array.fromIterable(Map.groupBy(dismissals, (dismissal) => dismissal.id)), ([id, { length }]) =>
      length > 1 ? [id] : []
    )
  )
  const publishedModel = findings.snapshot()?.checkContext.model
  const items = Array.flatMap(
    Array.dedupeWith(dismissals, (a, b) => a.id === b.id),
    ({ id, reason }) => {
      // Preserve request order. A finding is stale unless saved or rejected for a more specific reason.
      const duplicate = duplicated.has(id)
      reasons.set(id, duplicate ? "Duplicate" : "Stale")
      const versioned = findings.resolve(id)
      if (versioned === undefined || duplicate) {
        return []
      }
      if (versioned === "NotDismissible") {
        reasons.set(id, versioned)
        return []
      }
      return [{ findingId: id, dismissal: Report.pinDismissal(versioned, reason) }]
    }
  )
  const accepted: Array<Report.FindingId> = []
  if (Array.isReadonlyArrayNonEmpty(items)) {
    yield* Effect.gen(function* () {
      const { models, threshold } = yield* TraitsConfig.CurrentTraitsConfig
      const model = models.decision
      if (publishedModel === undefined || !sameModelReference(publishedModel, model)) {
        return
      }
      const selected = yield* Input.select
      const resolved = yield* Trait.traits
      const paths = new Set(selected)
      const versions = new Map(Array.map(resolved, ({ pin }) => [pin.path, pin.digest] as const))
      const digests = new Map<WorkspacePath, Result.Result<Digest.Digest, Input.InputResolutionError>>()
      const candidates: Array<DismissalProposal> = []
      for (const item of items) {
        const { file, trait } = item.dismissal
        const { path } = file
        if (!paths.has(path) || versions.get(trait.path) !== trait.digest) {
          continue
        }
        let current = digests.get(path)
        if (current === undefined) {
          const input = yield* Effect.result(Input.read(path))
          if (Result.isFailure(input)) {
            current = Result.fail(input.failure)
          } else {
            const { digest } = yield* FilePin.fromInput(input.success)
            current = Result.succeed(digest)
          }
          digests.set(path, current)
        }
        if (Result.isFailure(current)) {
          reasons.set(item.findingId, "Unreadable")
        } else if (current.success === file.digest) {
          candidates.push(item)
        }
      }
      if (Array.isReadonlyArrayEmpty(candidates)) {
        return
      }
      const saved = yield* save({ model, threshold, proposals: candidates })
      for (const { findingId: id } of saved) {
        accepted.push(id)
        reasons.delete(id)
      }
      findings.dismiss(new Map(Array.map(saved, (entry) => [entry.findingId, entry.dismissal.value.reason] as const)))
    }).pipe(Effect.provide([TraitsConfig.layer, TraitsLock.layer]))
  }
  return {
    accepted,
    rejected: Array.fromIterable(Iterable.map(reasons, ([id, reason]) => ({ id, reason })))
  }
})
