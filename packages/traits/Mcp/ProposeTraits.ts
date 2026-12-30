import * as McpSchema from "effect/ai/McpSchema"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as S from "effect/Schema"

import * as Evolution from "../Evolution/index.ts"
import { GitFiles, GitIgnore, GitSubmodule } from "../Git/index.ts"
import * as Preflight from "../Preflight/index.ts"
import { FileAccessError } from "../schema/index.ts"
import * as Tension from "../Tension/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { ProcessError } from "../util/ProcessUtil.ts"
import * as TraitAdoption from "./Elicitations/TraitAdoption.ts"
import { dependencies } from "./Reflect.ts"

export const ProposeTraits = Tool.make("proposeTraits", {
  description:
    "Submits the changes drafted after reflect for user approval, all in one call, including changes pending from earlier messages. Each change is an evolution as evolve takes it: a new trait has only after, with a directory, and a change to existing traits lists every trait file it replaces in before and gives their complete replacements in after, which is how a trait is revised, merged, split or removed. The user decides on each change separately, so combine changes that touch the same file or offer them as alternatives. A change in tension with existing traits is not put to the user yet: the result lists the tensions and next says how to repeat the call with alternatives. A change that would save a trait in a directory Git ignores, such as node_modules, fails before the user is asked. This tool does not save traits.",
  parameters: S.Struct({
    changes: Evolution.TraitChanges.annotateKey({
      description: "The changes to propose, each with a concrete reason."
    })
  }),
  success: TraitAdoption.TraitAdoptionOutcome,
  failure: S.Union([FileAccessError, Evolution.EvolutionError, ProcessError]),
  dependencies: [McpSchema.McpServerClient, ...dependencies]
})
  .annotate(Tool.Title, "Propose Traits")
  .annotate(Tool.Strict, true)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(ProposeTraits)

const assess = Effect.fnUntraced(function* (change: Evolution.EvolveInput) {
  const placed = yield* Evolution.PlacedChange.fromEvolveInput(change)
  const within = yield* GitFiles.CurrentListing.useSync((listing) => GitSubmodule.containing(listing.submodules))
  const [ignored] = yield* pipe(
    Array.map(placed.proposed, (proposed) => proposed.pin.path),
    Array.filter((path) => Option.isNone(within(path))),
    GitIgnore.ignored,
    Effect.orElseSucceed(() => Array.empty<string>())
  )
  if (ignored !== undefined) {
    return yield* Evolution.EvolutionError.make({
      reason: Evolution.EvolutionErrorReason.cases.Unreachable.make({ path: ignored })
    })
  }
  // A change is still worth showing when it cannot be compared, so this gives none without a working setup.
  return yield* Tension.detectChanges([placed]).pipe(
    Effect.provide(Preflight.layer),
    Effect.orElseSucceed(() => Array.empty<Tension.Tension>()),
    Effect.map((tensions) => ({ placed, tensions }) satisfies TraitAdoption.AssessedChange)
  )
})

export const layer = toolkit.toLayer({
  proposeTraits: Effect.fn("Mcp.proposeTraits")(
    function* (params) {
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
    },
    Effect.provide([TraitsConfig.layer, GitFiles.layer])
  )
})
