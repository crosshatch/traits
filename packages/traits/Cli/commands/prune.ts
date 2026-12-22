import { Array, Effect, Layer } from "effect"
import { Command, Flag } from "effect/cli"

import * as Database from "../../Database/index.ts"
import * as Evaluation from "../../Evaluation/index.ts"
import * as GitRoot from "../../Git/GitRoot.ts"
import * as Preflight from "../../Preflight/index.ts"
import * as Format from "../../util/Format.ts"
import * as Display from "../Display.ts"

export const prune = Command.make("prune", {
  dryRun: Flag.Boolean("dry-run").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Print what would be deleted without deleting anything.")
  )
}).pipe(
  Command.withShortDescription("Delete the saved assessments that evaluating this checkout would not reuse."),
  Command.withDescription(
    "Deletes every saved assessment that an evaluation of the current checkout would not reuse: those of files that are no longer checked, of traits that no longer exist, of decision models other than the configured one and of earlier versions of files and traits. Nothing else deletes saved assessments. Returning to a deleted version, such as by switching branches or reverting, asks the decision model again."
  ),
  Command.withHandler(
    Effect.fn("Cli.Prune")(function* ({ dryRun }) {
      const { kept, ...unreachable } = yield* Database.Prune.assessments({ dryRun }).pipe(Evaluation.fromFs)
      const reasons: ReadonlyArray<{ readonly count: number; readonly label: string }> = [
        { count: unreachable.file, label: "file no longer checked" },
        { count: unreachable.trait, label: "trait no longer present" },
        { count: unreachable.model, label: "decision model no longer configured" },
        { count: unreachable.superseded, label: "earlier version of a file or trait" }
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
  Command.provide(Layer.mergeAll(Database.layer, Preflight.configuration).pipe(Layer.provideMerge(GitRoot.layer)))
)
