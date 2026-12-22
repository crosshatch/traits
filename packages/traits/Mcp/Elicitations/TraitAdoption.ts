import { Array, Effect, FileSystem, Path, Predicate, Schema as S } from "effect"

import * as Evolution from "../../Evolution/index.ts"
import { GitRoot } from "../../Git/GitRoot.ts"
import type { TraitDraft } from "../../Trait/index.ts"
import * as Elicitation from "../Elicitation.ts"

const approved = "Call evolve with the exact evolution, then evaluate if available."

export type TraitAdoptionOutcome = typeof TraitAdoptionOutcome.Type
export const TraitAdoptionOutcome = S.TaggedUnion({
  Approved: { evolution: Evolution.EvolveInput, instructions: S.String },
  Review: { evolution: Evolution.EvolveInput, prompt: Elicitation.Prompt, instructions: S.String },
  Dismissed: { instructions: S.String },
  Failed: { instructions: S.String }
})

export const propose = Effect.fn("TraitAdoption.propose")(function* (candidate: TraitDraft) {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const found = yield* fs.exists(path.join(root, candidate.directory)).pipe(Effect.orElseSucceed(() => false))
  const destination =
    candidate.directory === "." ? "repository root" : `${candidate.directory}/${found ? "" : " (create)"}`
  const message = Array.join(
    Array.filter(
      [
        `Adopt the trait “${candidate.name}”?`,
        candidate.meta && "Scope: trait definitions only",
        candidate.subject && `Applies to: ${candidate.subject}`,
        candidate.assertion === undefined ? `Guidance only: ${candidate.purpose}` : `Assertion: ${candidate.assertion}`,
        candidate.prelude && "Runs an agent before each evaluation.",
        `Save in: ${destination}`
      ],
      Predicate.isNotUndefined
    ),
    "\n\n"
  )
  const result = yield* Elicitation.make({
    message,
    schema: S.Struct({ adopt: S.Boolean.annotate({ title: "Adopt this trait", default: false }) }),
    options: [
      { label: "Adopt", next: approved },
      { label: "Skip", next: "Stop. Do not call evolve or ask again." }
    ]
  }).pipe(Effect.catchTags({ ElicitationDeclined: () => Effect.undefined }))
  if (result === undefined)
    return TraitAdoptionOutcome.cases.Failed.make({
      instructions: "Report that the approval form failed. Do not call evolve."
    })
  if (result.action !== "client" && (result.action !== "accept" || !result.content.adopt))
    return TraitAdoptionOutcome.cases.Dismissed.make({ instructions: "Stop. Do not ask again or call evolve." })
  const evolution = { before: [], after: [candidate], reason: candidate.purpose }
  if (result.action === "client") {
    const { prompt, instructions } = result
    return TraitAdoptionOutcome.cases.Review.make({ evolution, prompt, instructions })
  }
  return TraitAdoptionOutcome.cases.Approved.make({
    evolution,
    instructions: `The user approved this trait. ${approved}`
  })
})
