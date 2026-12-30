import * as Command from "effect/cli/Command"
import * as Flag from "effect/cli/Flag"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"

import { ProjectStore, pullAssessments } from "../../Local/index.ts"
import * as Format from "../../util/Format.ts"
import * as Display from "../Display.ts"

export const pull = Command.make("pull", {
  cacheKey: Flag.String("cache-key").pipe(
    Flag.withDefault("default"),
    Flag.withDescription(
      "The namespace the GitHub Action saved the decisions under, which is its cache-key input. The newest decisions under it are pulled, whichever branch saved them."
    )
  )
}).pipe(
  Command.withShortDescription("Add the decisions saved by the GitHub Action to the local database."),
  Command.withDescription(
    "Downloads the newest decisions that the GitHub Action saved for this repository and adds them to traits.sqlite, so a local check reuses them instead of asking the decision model again. Assessments and trait comparisons already saved locally are kept as they are, with their dismissals. Needs the GitHub CLI, gh, signed in with access to the repository."
  ),
  Command.withHandler(
    Effect.fn("Cli.Pull")(function* (args) {
      const added = yield* pullAssessments(args.cacheKey)
      yield* added.pipe(
        Option.match({
          onNone: () => "No run of the GitHub Action has saved decisions for this repository.",
          onSome: (count) => `Added ${Format.pluralize(count, "saved decision")}.`
        }),
        Display.log
      )
    })
  ),
  Command.provide(ProjectStore.layer)
)
