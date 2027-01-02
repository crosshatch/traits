import * as Argument from "effect/cli/Argument"
import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"

import * as Acquisition from "../../../Acquisition/index.ts"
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
        "The trait file to rule on, relative to the current directory, such as std.traits/direct-callbacks.trait. It must be one Git does not list for the project."
      )
    )
  }).pipe(
    Command.withDescription(description),
    Command.withHandler(
      Effect.fn("Cli.Acquisition.Ruling")(function* (args) {
        const path = yield* WorkspaceRelative.file(args.trait)
        yield* Acquisition.record({ path, enabled })
        yield* Display.log(
          enabled
            ? `Enabled ${path}. Run traits check --trait ${path} to see what it flags. Commit traits-lock.json.`
            : `Disabled ${path}, so it is not checked against. Commit traits-lock.json.`
        )
      })
    ),
    Command.provide(ProjectStore.layerConfigured)
  )

export const enable = ruling({
  name: "enable",
  enabled: true,
  description:
    "Enables one trait from outside the project's own files, so that it is checked against, whatever ruling it had. The ruling is saved in traits-lock.json with the digest of the definition the file holds now. Nothing is compared or checked first: to see what a trait duplicates and what it would flag before ruling on it, ask an agent connected to the Traits MCP server to review it."
})

export const disable = ruling({
  name: "disable",
  enabled: false,
  description:
    "Disables one trait from outside the project's own files, so that it is not checked against, whatever ruling it had. The ruling is saved in traits-lock.json with the digest of the definition the file holds now, so the trait is asked about again only once its definition changes."
})
