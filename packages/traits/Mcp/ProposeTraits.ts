import { Effect, FileSystem, Path, Schema as S } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"

import * as Evolution from "../Evolution/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { FileAccessError } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitAdoption from "./Elicitations/TraitAdoption.ts"

export const ProposeTraits = Tool.make("proposeTraits", {
  description:
    "After reviewing reflect drafts against the conversation, submit every complete corrected trait for user approval in one call, including drafts pending from earlier messages. The user decides on each trait separately. Follow the returned instructions. Never retry a dismissal. This tool does not save traits.",
  parameters: S.Struct({
    traits: Evolution.TraitDrafts.annotateKey({
      description: "The reviewed traits to propose together, each complete and independent of the others."
    })
  }),
  success: TraitAdoption.TraitAdoptionOutcome,
  failure: FileAccessError,
  dependencies: [McpSchema.McpServerClient, GitRoot, FileSystem.FileSystem, Path.Path]
})
  .annotate(Tool.Title, "Propose Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(ProposeTraits)

export const layer = toolkit.toLayer({
  proposeTraits: Effect.fn("Mcp.proposeTraits")(({ traits }) =>
    TraitAdoption.propose(traits).pipe(Effect.provide(TraitsConfig.layer))
  )
})
