import { Array, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import { pruneAssessments } from "../../Assessment/index.ts"
import { pruneComparisons } from "../../Comparison/index.ts"
import { ProjectStore } from "../../Local/index.ts"
import * as Format from "../../util/Format.ts"
import * as Display from "../Display.ts"

export const prune = Command.make("prune", {
  dryRun: Flag.Boolean("dry-run").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Print what would be deleted without deleting anything.")
  )
}).pipe(
  Command.withShortDescription("Delete the saved assessments and comparisons that this checkout would not reuse."),
  Command.withDescription(
    "Deletes every saved assessment that a check of the current checkout would not reuse: those of files that are no longer checked, of traits that no longer exist, of decision models other than the configured one and of earlier versions of files and of traits' criteria. It also deletes every saved comparison of two traits that a search for tensions would not reuse: those of earlier versions of a trait, of traits that no longer exist and of decision models other than the configured one. Nothing else deletes saved assessments or comparisons. Returning to a deleted version, such as by switching branches or reverting, asks the decision model again."
  ),
  Command.withHandler(
    Effect.fn("Cli.Prune")(function* ({ dryRun }) {
      const comparisons = yield* pruneComparisons({ dryRun })
      const { kept, ...unreachable } = yield* pruneAssessments({ dryRun })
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
            ...Array.map(reasons, ({ count, label }) => `  ${Format.count(count)} ${label}`),
            `${dryRun ? "Would delete" : "Deleted"} ${Format.count(comparisons.unreachable)} of ${Format.pluralize(comparisons.unreachable + comparisons.kept, "saved comparison")} of traits.`
          ],
          "\n"
        )
      )
    })
  ),
  Command.provide(ProjectStore.configured)
)
