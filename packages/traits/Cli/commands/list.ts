import * as Array from "effect/Array"
import * as Argument from "effect/cli/Argument"
import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"

import * as Input from "../../Input/index.ts"
import * as Preflight from "../../Preflight/index.ts"
import * as Trait from "../../Trait/index.ts"
import * as FileTree from "../../util/FileTree.ts"
import * as Display from "../Display.ts"

export const list = Command.make("list", {
  kind: Argument.ChoiceWithValue("kind", [
    [
      "traits",
      Effect.map(Trait.partitioned, ({ enabled, disabled }) => [
        FileTree.renderSection("Traits", enabled),
        ...(Array.isReadonlyArrayNonEmpty(disabled) ? [FileTree.renderSection("Disabled traits", disabled)] : [])
      ])
    ],
    ["files", Effect.map(Input.select, (files) => [FileTree.renderSection("Files", files)])]
  ]).pipe(
    Argument.withDescription(
      "What to show: traits for the trait files that apply, followed by those that disable turns off, or files for the files that are checked."
    )
  )
}).pipe(
  Command.withDescription(
    "Show as a tree the trait files that apply and those that disable turns off, or the files that are checked."
  ),
  Command.withHandler(
    Effect.fn("Cli.List")(function* (args) {
      const sections = yield* args.kind
      yield* Display.log(Array.join(sections, "\n\n"))
    })
  ),
  Command.provide(Preflight.layerConfiguration)
)
