import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"

import * as Check from "../../Check/index.ts"
import { ProjectStore, prepareSnapshot } from "../../Local/index.ts"
import * as Format from "../../util/Format.ts"
import * as Display from "../Display.ts"
import { snapshot } from "../Flags.ts"

export const baseline = Command.make("baseline", { snapshot }).pipe(
  Command.withShortDescription("Take the codebase as it stands as the baseline, which passes every trait."),
  Command.withDescription(
    "Records every file a check would assess as passing every trait that applies to it, without asking the decision model. Use it to start using Traits in a codebase you trust, so that checks cover only what changes afterwards. A baseline pass holds for one version of a file, one version of a trait's criteria and the configured decision model: editing the file or the trait's criteria, adding a trait or changing the model brings the usual check back. The baseline is saved in traits.sqlite beside the decisions, so traits prune deletes the passes the checkout cannot reuse."
  ),
  Command.withHandler(
    Effect.fn("Cli.Baseline")(function* (args) {
      const saveSnapshot = args.snapshot === undefined ? () => Effect.void : yield* prepareSnapshot(args.snapshot)
      const added = yield* Check.baseline
      yield* saveSnapshot()
      yield* Display.log(`Added ${Format.pluralize(added, "check")} of a file against a trait to the baseline.`)
    }, Effect.scoped)
  ),
  Command.provide(ProjectStore.layerConfigured)
)
