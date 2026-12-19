import { Effect } from "effect"
import { Command } from "effect/cli"

import * as TraitsConfig from "../../../TraitsConfig/index.ts"
import * as WorkspaceFiles from "../../../WorkspaceFiles.ts"
import * as Display from "../../Display.ts"
import * as FileTree from "../../FileTree.ts"

export const files = Command.make("files").pipe(
  Command.withDescription("Show files selected for evaluation as a tree."),
  Command.withHandler(
    Effect.fn("Cli.List.Files")(function* () {
      const { files } = yield* WorkspaceFiles.list
      yield* Display.log(FileTree.renderSection("Files", files))
    }, Effect.provide(TraitsConfig.layer))
  )
)
