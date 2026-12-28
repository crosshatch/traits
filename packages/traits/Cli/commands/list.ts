import { Effect } from "effect"
import { Argument, Command } from "effect/cli"

import * as Input from "../../Input/index.ts"
import * as Preflight from "../../Preflight/index.ts"
import * as Trait from "../../Trait/index.ts"
import * as Display from "../Display.ts"
import * as FileTree from "../FileTree.ts"

export const list = Command.make("list", {
  kind: Argument.ChoiceWithValue("kind", [
    ["traits", { title: "Traits", select: Trait.discover }],
    ["files", { title: "Files", select: Input.select }]
  ]).pipe(
    Argument.withDescription(
      "What to show: traits for the selected trait definitions, files for the files selected for checking."
    )
  )
}).pipe(
  Command.withDescription("Show selected traits or files as a tree."),
  Command.withHandler(
    Effect.fn("Cli.List")(function* ({ kind: { title, select } }) {
      const paths = yield* select
      yield* Display.log(FileTree.renderSection(title, paths))
    })
  ),
  Command.provide(Preflight.configuration)
)
