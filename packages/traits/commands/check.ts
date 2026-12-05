import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import { ensureTraitIntegrity } from "../Integrity/ensureTraitIntegrity.ts"

export const check = Command.make("check", {
  directory: Flag.String("directory").pipe(
    Flag.withDefault("traits"),
    Flag.withDescription("The directory the traits are kept in, relative to the repository root.")
  ),
  base: Flag.String("base").pipe(
    Flag.withDefault("HEAD"),
    Flag.withDescription(
      "The commit the traits will be merged into. Traits can derive only from traits that exist now or existed in its history, and every trait revised since it must say why."
    )
  )
}).pipe(
  Command.withDescription(
    "Checks the traits and the retired traits: every file parses and is named for its trait, retired names stay reserved, lineages name only traits that will exist once merged, and every revision since the base says why."
  ),
  Command.withHandler(
    Effect.fnUntraced(function* (options) {
      const count = yield* ensureTraitIntegrity(options)
      yield* Console.log(`All ${count.active} traits in force and ${count.retired} retired traits are in order.`)
    })
  )
)
