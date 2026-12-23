import { Array, Effect, Layer } from "effect"
import { Command, Flag } from "effect/cli"

import * as Check from "../../Check/index.ts"
import * as Database from "../../Database/index.ts"
import * as GitRoot from "../../Git/GitRoot.ts"
import * as Preflight from "../../Preflight/index.ts"
import * as Format from "../../util/Format.ts"
import * as Display from "../Display.ts"
import * as Store from "../Store.ts"

export const prune = Command.make("prune", {
  shared: Flag.Boolean("shared").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Allow deletion from the repository-wide shared store.")
  ),
  dryRun: Flag.Boolean("dry-run").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Print what would be deleted without deleting anything.")
  )
}).pipe(
  Command.withShortDescription("Delete the saved assessments that checking this checkout would not reuse."),
  Command.withDescription(
    "Deletes every saved assessment that a check of the current checkout would not reuse: those of files that are no longer checked, of traits that no longer exist, of decision models other than the configured one and of earlier versions of files and of traits' criteria. Nothing else deletes saved assessments. Returning to a deleted version, such as by switching branches or reverting, asks the decision model again."
  ),
  Command.withHandler(
    Effect.fn("Cli.Prune")(function* ({ dryRun, shared }) {
      const remote = yield* Effect.serviceOption(Database.Sqlite.Sqlite)
      if (!dryRun && !shared && remote._tag === "Some")
        return yield* Database.Sqlite.error(
          "Pruning affects every branch and developer. Use --dry-run to preview or --shared to delete."
        )
      const { kept, ...unreachable } = yield* Database.Prune.assessments({ dryRun }).pipe(Check.fromFs)
      const reasons: ReadonlyArray<{ readonly count: number; readonly label: string }> = [
        { count: unreachable.file, label: "file no longer checked" },
        { count: unreachable.trait, label: "trait no longer present" },
        { count: unreachable.model, label: "decision model no longer configured" },
        { count: unreachable.superseded, label: "earlier version of a file or a trait's criteria" }
      ]
      const deleted = Array.reduce(reasons, 0, (total, { count }) => total + count)
      const total = Format.pluralize(deleted + kept, "saved assessment")
      yield* Display.log(
        Array.join(
          [
            `${dryRun ? "Would delete" : "Deleted"} ${Format.count(deleted)} of ${total}.`,
            ...Array.map(reasons, ({ count, label }) => `  ${Format.count(count)} ${label}`)
          ],
          "\n"
        )
      )
    })
  ),
  Command.provide(
    Layer.mergeAll(Database.layer, Preflight.configuration, Store.layer).pipe(Layer.provideMerge(GitRoot.layer))
  )
)
