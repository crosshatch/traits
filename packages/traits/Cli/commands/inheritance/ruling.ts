import { Effect } from "effect"
import { Argument, Command } from "effect/cli"

import * as Inheritance from "../../../Inheritance/index.ts"
import { ProjectStore } from "../../../Local/index.ts"
import * as Display from "../../Display.ts"
import * as WorkspaceRelative from "../../WorkspaceRelative.ts"

const ruling = ({
  name,
  enabled,
  description
}: {
  readonly name: string
  readonly enabled: boolean
  readonly description: string
}) =>
  Command.make(name, {
    trait: Argument.String("trait").pipe(
      Argument.withDescription(
        "The trait file to rule on, relative to the current directory, such as std.traits/direct-callbacks.md. It must be one Git does not list for the project."
      )
    )
  }).pipe(
    Command.withDescription(description),
    Command.withHandler(
      Effect.fn("Cli.Inheritance.Ruling")(function* (args) {
        const path = yield* WorkspaceRelative.file(args.trait)
        yield* Inheritance.record({ path, enabled })
        yield* Display.log(
          enabled
            ? `Enabled ${path}. Run traits check --trait ${path} to see what it flags. Commit traits.json.`
            : `Disabled ${path}, so it is not checked against. Commit traits.json.`
        )
      })
    ),
    Command.provide(ProjectStore.layerConfigured)
  )

export const enable = ruling({
  name: "enable",
  enabled: true,
  description:
    "Enables one trait from outside the project's own files, so that it is checked against, whatever ruling it had. The ruling is saved in traits.json with the digest of the definition the file holds now. Nothing is compared or checked first: to see what a trait duplicates and what it would flag before ruling on it, ask an agent connected to the Traits MCP server to review it."
})

export const disable = ruling({
  name: "disable",
  enabled: false,
  description:
    "Disables one trait from outside the project's own files, so that it is not checked against, whatever ruling it had. The ruling is saved in traits.json with the digest of the definition the file holds now, so the trait is asked about again only once its definition changes."
})
