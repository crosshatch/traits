import { Record } from "effect"

import * as Assessment from "../Assessment/Assessment.ts"
import type { Dispute } from "../Assessment/Dispute.ts"
import type { Threshold } from "../schema/Threshold.ts"
import { type DecisionModel, sameDecisionModel } from "../TraitsConfig/ModelConfig.ts"
import type { Digest } from "../util/Digest.ts"
import { empty, type TraitsState } from "./TraitsState.ts"

/** Merge into the latest state under the store lock. Never recreate a missing or superseded assessment. */
export const applyDisputes = <
  A extends {
    readonly dispute: Dispute
    readonly fileDigest: Digest
    readonly traitDigest: Digest
  }
>(
  state: TraitsState | undefined,
  model: DecisionModel,
  disputes: ReadonlyArray<A>,
  threshold: Threshold
) => {
  const accepted: Array<A> = []
  if (state === undefined || !sameDecisionModel(state.model, model))
    return { state: state ?? empty(model, threshold), accepted }
  const files = { ...state.files }
  for (const item of disputes) {
    const { dispute, fileDigest, traitDigest } = item
    const { path, trait } = dispute
    if (!Record.has(files, path) || state.traits[trait] !== traitDigest) continue
    const file = files[path]
    if (file?.digest !== fileDigest || !Record.has(file.traits, trait)) continue
    const assessment = file.traits[trait]
    if (assessment === undefined) continue
    const updated = Assessment.applyDisputes(assessment, threshold, [dispute], path, trait)
    // A concurrent evaluation may have saved different cutoffs. Keep its snapshot valid.
    if (updated.accepted.length === 0 || !Assessment.validDisputes(updated.assessment, state.threshold)) continue
    files[path] = { ...file, traits: { ...file.traits, [trait]: updated.assessment } }
    accepted.push(item)
  }
  return { state: accepted.length > 0 ? { ...state, files } : state, accepted }
}
