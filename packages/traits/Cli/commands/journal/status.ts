import { Effect } from "effect"
import { Command } from "effect/cli"

import { Journal } from "../../../Evolution/index.ts"
import * as Display from "../../Display.ts"

export const status = Command.make("status").pipe(
  Command.withDescription("Says whether trait changes are recorded in traits.journal."),
  Command.withHandler(
    Effect.fn("Cli.Journal.Status")(function* () {
      const journal = yield* Journal.Journal
      const enabled = yield* journal.enabled
      if (!enabled) return yield* Display.log("The journal is off. Turn it on with `traits journal enable`.")
      yield* Display.log(`The journal is on. Trait changes are recorded in ${Journal.filename}.`)
    })
  )
)
