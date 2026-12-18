import { Console, Effect, Layer } from "effect"
import { Command } from "effect/cli"

import * as GitRoot from "../../Git/GitRoot.ts"
import * as TraitsConfig from "../../TraitsConfig/index.ts"
import * as WorkspaceFiles from "../../WorkspaceFiles.ts"
import * as FileTree from "../FileTree.ts"

export const list = Command.make("list").pipe(
  Command.withDescription(
    "Prints the traits and the files that evaluate would check against them, each as a file tree, without asking the model anything. The files are those Git tracks or would track, narrowed by include and exclude in the project configuration. The traits are the trait files among them, along with those whitelist adds."
  ),
  Command.withHandler(
    Effect.fn("Cli.List")(
      function* () {
        const { traitFiles, files } = yield* WorkspaceFiles.list
        yield* Console.log(
          `${FileTree.renderSection("Traits", traitFiles)}\n\n${FileTree.renderSection("Files", files)}`
        )
      },
      Effect.provide(
        Layer.effect(TraitsConfig.CurrentTraitsConfig, TraitsConfig.load).pipe(Layer.provideMerge(GitRoot.layer))
      )
    )
  )
)
