import { Effect } from "effect"
import { Command } from "effect/cli"

import * as TraitsConfig from "../../../TraitsConfig/index.ts"
import * as WorkspaceFiles from "../../../WorkspaceFiles.ts"
import * as Display from "../../Display.ts"
import * as FileTree from "../../FileTree.ts"

export const traits = Command.make("traits").pipe(
  Command.withDescription("Show selected trait definitions as a file tree."),
  Command.withHandler(
    Effect.fn("Cli.List.Traits")(function* () {
      const { traitFiles } = yield* WorkspaceFiles.list
      yield* Display.log(FileTree.renderSection("Traits", traitFiles))
    }, Effect.provide(TraitsConfig.layer))
  )
)
