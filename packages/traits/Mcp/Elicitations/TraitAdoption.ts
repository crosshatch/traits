import { Array, Effect, Predicate, Schema as S } from "effect"

import type { TraitDraft } from "../../Trait/index.ts"
import * as Elicitation from "../Elicitation.ts"

export const propose = Effect.fn("TraitAdoption.propose")(function* (candidate: TraitDraft) {
  const message = Array.join(
    Array.filter(
      [
        `Adopt the trait “${candidate.name}”?`,
        candidate.directory === "."
          ? "Save in: repository root"
          : `Save in: ${candidate.directory}/ (create if needed)`,
        candidate.meta && "Scope: trait definitions only",
        candidate.subject && `Applies to: ${candidate.subject}`,
        candidate.assertion ?? "Guidance only",
        `Purpose: ${candidate.purpose}`,
        candidate.path && `Paths: ${Array.join(Array.ensure(candidate.path), ", ")}`,
        candidate.content && `Content patterns: ${Array.join(Array.ensure(candidate.content), ", ")}`,
        candidate.prelude && `Before evaluation: ${candidate.prelude}`,
        candidate.body
      ],
      Predicate.isNotUndefined
    ),
    "\n\n"
  )
  const result = yield* Elicitation.make({
    message,
    schema: S.Struct({ adopt: S.Boolean.annotate({ title: "Adopt this trait", default: false }) }),
    instructions:
      "Offer Adopt or Skip. Only after explicit approval call evolve with the exact evolution, then evaluate if available. Otherwise stop."
  }).pipe(Effect.catchTags({ ElicitationDeclined: () => Effect.undefined }))
  if (result === undefined)
    return { status: "failed" as const, instructions: "Report that the approval form failed. Do not call evolve." }
  if (result.action !== "client" && (result.action !== "accept" || !result.content.adopt))
    return { status: "dismissed" as const, instructions: "Stop. Do not ask again or call evolve." }
  return {
    status: result.action === "client" ? ("review" as const) : ("approved" as const),
    evolution: { before: [], after: [candidate], reason: candidate.purpose },
    instructions:
      result.action === "client"
        ? result.instructions
        : "The user approved this trait. Call evolve with the exact evolution, then evaluate if available."
  }
})
