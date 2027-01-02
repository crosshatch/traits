import * as Array from "effect/Array"
import * as Command from "effect/cli/Command"
import * as Flag from "effect/cli/Flag"
import * as Effect from "effect/Effect"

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
  Command.withShortDescription(
    "Delete the saved decisions, passes and comparisons that this checkout would not reuse."
  ),
  Command.withDescription(
    "Deletes every saved decision, dismissal and baseline pass that a check of the current checkout would not reuse: those of files that are no longer checked, of decision models other than the configured one, of segments that no checked file holds now and of criteria that no trait holds now. It also deletes every saved comparison of two traits that a search for tensions would not reuse: those of earlier versions of a trait, of traits that no longer exist and of decision models other than the configured one. Nothing else deletes saved decisions, passes or comparisons. Returning to a deleted version, such as by switching branches or reverting, asks the decision model again."
  ),
  Command.withHandler(
    Effect.fn("Cli.Prune")(function* ({ dryRun }) {
      const comparisons = yield* pruneComparisons({ dryRun })
      const { kept, ...unreachable } = yield* pruneAssessments({ dryRun })
      const reasons: ReadonlyArray<{ readonly count: number; readonly label: string }> = [
        { count: unreachable.file, label: "file no longer checked" },
        { count: unreachable.model, label: "decision model no longer configured" },
        { count: unreachable.superseded, label: "segment no checked file holds now, or criteria no trait holds now" }
      ]
      const deleted = Array.reduce(reasons, 0, (total, reason) => total + reason.count)
      const total = `${Format.count(deleted + kept)} saved decisions and passes`
      yield* Display.log(
        Array.join(
          [
            `${dryRun ? "Would delete" : "Deleted"} ${Format.count(deleted)} of ${total}.`,
            ...Array.map(reasons, (reason) => `  ${Format.count(reason.count)} ${reason.label}`),
            `${dryRun ? "Would delete" : "Deleted"} ${Format.count(comparisons.unreachable)} of ${Format.pluralize(comparisons.unreachable + comparisons.kept, "saved comparison")} of traits.`
          ],
          "\n"
        )
      )
    })
  ),
  Command.provide(ProjectStore.layerConfigured)
)
