import * as McpSchema from "effect/ai/McpSchema"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import * as Evolution from "../Evolution/index.ts"
import * as Preflight from "../Preflight/index.ts"
import { FileAccessError } from "../schema/index.ts"
import * as Tension from "../Tension/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitAdoption from "./Elicitations/TraitAdoption.ts"
import { dependencies } from "./Reflect.ts"

export const ProposeTraits = Tool.make("proposeTraits", {
  description:
    "After drafting the changes reflect asked for, submit them all for user approval in one call, including changes pending from earlier messages. Each change is an evolution as evolve takes it: a new trait has only after, with a directory, and a change to existing traits lists every trait file it replaces in before and gives their complete replacements in after, which is how a trait is revised, merged, split or removed. Each trait a change would write is compared with every trait it keeps. When a change is in tension with existing traits nothing is asked yet: the result lists the tensions with instructions for drafting alternatives, and the call is repeated with that change given as { change, alternatives }. The user then chooses an alternative, keeps both traits as first proposed, or skips. The user decides on each change separately. Combine changes that touch the same file or offer them as alternatives. Follow the returned instructions. Never retry a dismissal. This tool does not save traits.",
  parameters: S.Struct({
    changes: Evolution.TraitChanges.annotateKey({
      description: "The changes to propose, each with a concrete reason."
    })
  }),
  success: TraitAdoption.TraitAdoptionOutcome,
  failure: S.Union([FileAccessError, Evolution.EvolutionError]),
  dependencies: [McpSchema.McpServerClient, ...dependencies]
})
  .annotate(Tool.Title, "Propose Traits")
  .annotate(Tool.Strict, true)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(ProposeTraits)

const assess = Effect.fnUntraced(function* (change: Evolution.EvolveInput) {
  const placed = yield* Evolution.PlacedChange.fromEvolveInput(change)
  // A change is still worth showing when it cannot be compared, so this gives none without a working setup.
  return yield* Tension.detectChanges([placed]).pipe(
    Effect.provide(Preflight.layer),
    Effect.orElseSucceed(() => Array.empty<Tension.Tension>()),
    Effect.map((tensions) => ({ placed, tensions }) satisfies TraitAdoption.AssessedChange)
  )
})

export const layer = toolkit.toLayer({
  proposeTraits: Effect.fn("Mcp.proposeTraits")(function* (params) {
    const proposals = yield* Effect.forEach(
      params.changes,
      Effect.fnUntraced(function* (proposal) {
        if (!("alternatives" in proposal)) {
          return { original: yield* assess(proposal) } satisfies TraitAdoption.Proposal
        }
        return {
          original: yield* assess(proposal.change),
          alternatives: yield* Effect.forEach(proposal.alternatives, assess, { concurrency: 1 })
        } satisfies TraitAdoption.Proposal
      }),
      { concurrency: 1 }
    )
    // Alternatives are mutually exclusive. Separate questions must be safe to accept together.
    const claimed = new Set<string>()
    for (const { original, alternatives = [] } of proposals) {
      const paths = new Set<string>()
      for (const { placed } of [original, ...alternatives]) {
        for (const path of placed.change.before ?? []) {
          paths.add(path)
        }
        for (const { pin } of placed.proposed) {
          paths.add(pin.path)
        }
      }
      for (const path of paths) {
        if (claimed.has(path)) {
          return yield* Evolution.EvolutionError.make({
            reason: Evolution.EvolutionErrorReason.cases.OverlappingProposals.make({ path })
          })
        }
        claimed.add(path)
      }
    }
    return yield* TraitAdoption.propose(proposals)
  }, Effect.provide(TraitsConfig.layer))
})
