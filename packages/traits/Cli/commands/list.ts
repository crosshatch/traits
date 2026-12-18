import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import * as GitRoot from "../../Git/GitRoot.ts"
import * as TraitsConfig from "../../TraitsConfig/index.ts"
import * as WorkspaceFiles from "../../WorkspaceFiles.ts"
import * as Display from "../Display.ts"
import * as FileTree from "../FileTree.ts"

const show = (section: "traits" | "files") =>
  Effect.fn("Cli.List")(
    function* () {
      const { traitFiles, files } = yield* WorkspaceFiles.list
      yield* Display.log(
        section === "traits" ? FileTree.renderSection("Traits", traitFiles) : FileTree.renderSection("Files", files)
      )
    },
    Effect.provide(
      Layer.effect(TraitsConfig.CurrentTraitsConfig, TraitsConfig.load).pipe(Layer.provideMerge(GitRoot.layer))
    )
  )

const traits = Command.make("traits").pipe(
  Command.withDescription("Show selected trait definitions as a file tree."),
  Command.withHandler(show("traits"))
)

const files = Command.make("files").pipe(
  Command.withDescription("Show files selected for evaluation as a tree."),
  Command.withHandler(show("files"))
)

export const list = Command.make("list").pipe(
  Command.withDescription("Show selected traits or files as a tree."),
  Command.withSubcommands([traits, files])
)
