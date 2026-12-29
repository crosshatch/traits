import { Array, Effect } from "effect"
import { Command } from "effect/cli"

import * as Inheritance from "../../../Inheritance/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as FileTree from "../../FileTree.ts"
import * as WorkspaceRelative from "../../WorkspaceRelative.ts"
import { directory } from "./directory.ts"

export const status = Command.make("status", { directory }).pipe(
  Command.withDescription(
    "Shows where each trait from outside the project's own files stands: enabled, disabled, pending review, unreadable, or removed. Reads the files without calling the model."
  ),
  Command.withHandler(
    Effect.fn("Cli.Inheritance.Status")(function* (args) {
      const within = yield* WorkspaceRelative.directory(args.directory)
      const { enabled, disabled, pending, unreadable, removed } = yield* Inheritance.survey(within)
      const sections = Array.filter(
        [
          { title: "Enabled", paths: enabled },
          { title: "Disabled", paths: disabled },
          { title: "Pending", paths: Array.map(pending, (candidate) => candidate.path) },
          { title: "Unreadable", paths: unreadable },
          { title: "Removed", paths: removed }
        ],
        (section) => Array.isReadonlyArrayNonEmpty(section.paths)
      )
      for (const { title, paths } of sections) {
        yield* Display.log(FileTree.renderSection(title, paths), true)
      }
      yield* Display.log(
        `${Format.count(enabled.length)} enabled, ${Format.count(disabled.length)} disabled, ${Format.count(pending.length)} pending, ${Format.count(unreadable.length)} unreadable, ${Format.count(removed.length)} removed.${Array.isReadonlyArrayNonEmpty(pending) ? " Ask your agent to review them, or rule on each with `traits inheritance enable` or `disable`." : ""}`
      )
    })
  ),
  Command.provide(Preflight.layerConfiguration)
)
