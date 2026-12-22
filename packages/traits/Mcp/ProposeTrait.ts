import { Effect, FileSystem, Path, Schema as S } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"

import * as Evolution from "../Evolution/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { FileAccessError } from "../schema/FileAccessError.ts"
import { TraitDraft } from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitAdoption from "./Elicitations/TraitAdoption.ts"

export const ProposeTrait = Tool.make("proposeTrait", {
  description:
    "After reviewing a reflect draft against the conversation, submit the complete corrected trait for user approval. Follow the returned instructions. Never retry a dismissal. This tool does not save the trait.",
  parameters: TraitDraft,
  success: S.Struct({
    status: S.Literals(["approved", "review", "dismissed", "failed"]),
    evolution: Evolution.EvolveInput.pipe(S.optionalKey),
    instructions: S.String
  }),
  failure: FileAccessError,
  dependencies: [McpSchema.McpServerClient, GitRoot, FileSystem.FileSystem, Path.Path]
})
  .annotate(Tool.Title, "Propose Trait")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(ProposeTrait)

export const layer = toolkit.toLayer({
  proposeTrait: Effect.fn("Mcp.proposeTrait")((draft) =>
    TraitAdoption.propose(draft).pipe(Effect.provide(TraitsConfig.layer))
  )
})
