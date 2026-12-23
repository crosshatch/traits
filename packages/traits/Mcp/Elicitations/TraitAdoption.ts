import { Array, Effect, FileSystem, Path, Predicate, Record, Schema as S } from "effect"

import * as Evolution from "../../Evolution/index.ts"
import { GitRoot } from "../../Git/GitRoot.ts"
import type { TraitDraft } from "../../Trait/index.ts"
import * as Elicitation from "../Elicitation.ts"

const save =
  "Call evolve separately with each approved evolution unchanged in the evolution field, then check once if available."

export type TraitAdoptionStatus = typeof TraitAdoptionStatus.Type
export const TraitAdoptionStatus = S.TaggedUnion({
  Approved: { evolutions: S.Array(Evolution.EvolveInput) },
  Review: { proposals: S.Array(S.Struct({ prompt: Elicitation.Prompt, evolution: Evolution.EvolveInput })) },
  Dismissed: {},
  Failed: {}
})

export type TraitAdoptionOutcome = typeof TraitAdoptionOutcome.Type
export const TraitAdoptionOutcome = S.Struct({ status: TraitAdoptionStatus, instructions: S.String })

const describe = Effect.fn("TraitAdoption.describe")(function* (candidate: TraitDraft) {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const found = yield* fs.exists(path.join(root, candidate.directory)).pipe(Effect.orElseSucceed(() => false))
  const destination =
    candidate.directory === "." ? "repository root" : `${candidate.directory}/${found ? "" : " (create)"}`
  return Array.join(
    Array.filter(
      [
        `Adopt the trait “${candidate.name}”?`,
        candidate.meta && "Scope: trait definitions only",
        candidate.subject && `Applies to: ${candidate.subject}`,
        candidate.assertion === undefined ? `Guidance only: ${candidate.purpose}` : `Assertion: ${candidate.assertion}`,
        candidate.prelude && "Runs an agent before each check.",
        `Save in: ${destination}`
      ],
      Predicate.isNotUndefined
    ),
    "\n\n"
  )
})

export const propose = Effect.fn("TraitAdoption.propose")(function* (candidates: Evolution.TraitDrafts) {
  const proposals = yield* Effect.forEach(
    candidates,
    Effect.fnUntraced(function* (candidate) {
      const question = yield* describe(candidate)
      const evolution: Evolution.EvolveInput = { after: [candidate], reason: candidate.purpose }
      const key = candidate.directory === "." ? candidate.name : `${candidate.directory}/${candidate.name}`
      return { key, question, evolution }
    }),
    { concurrency: 1 }
  )
  const result = yield* Elicitation.make({
    message: Array.join(
      Array.map(proposals, ({ question }) => question),
      "\n\n---\n\n"
    ),
    schema: S.Struct(
      Record.fromIterableWith(proposals, ({ key }) => [
        key,
        S.Boolean.annotate({ title: `Adopt ${key}`, default: false })
      ])
    ),
    options: [
      { label: "Adopt", next: "Call evolve with this proposal's exact evolution." },
      { label: "Skip", next: "Do not call evolve for this proposal or ask about it again." }
    ],
    instructions: `Ask about every proposal, each as its own question, together in one dialog when your UI accepts several questions. Once all are answered, ${save}`
  }).pipe(Effect.catchTags({ ElicitationDeclined: () => Effect.undefined }))
  if (result === undefined)
    return TraitAdoptionOutcome.make({
      status: TraitAdoptionStatus.cases.Failed.make({}),
      instructions: "Report that the approval form failed. Do not call evolve."
    })
  if (result.action === "client")
    return TraitAdoptionOutcome.make({
      status: TraitAdoptionStatus.cases.Review.make({
        proposals: Array.map(proposals, ({ question, evolution }) => ({
          prompt: { question, options: result.prompt.options },
          evolution
        }))
      }),
      instructions: result.instructions
    })
  const adopted = result.action === "accept" ? Array.filter(proposals, ({ key }) => result.content[key] === true) : []
  if (!Array.isArrayNonEmpty(adopted))
    return TraitAdoptionOutcome.make({
      status: TraitAdoptionStatus.cases.Dismissed.make({}),
      instructions: "Stop. Do not ask again or call evolve."
    })
  return TraitAdoptionOutcome.make({
    status: TraitAdoptionStatus.cases.Approved.make({ evolutions: Array.map(adopted, ({ evolution }) => evolution) }),
    instructions: `The user approved only these traits. ${save} Do not ask again about any other proposed trait.`
  })
})
