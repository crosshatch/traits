import { Effect } from "effect"
import { Command } from "effect/cli"

import { Journal } from "../../../Evolution/index.ts"
import * as Display from "../../Display.ts"

export const status = Command.make("status").pipe(
  Command.withDescription("Says whether trait changes are recorded in traits.journal."),
  Command.withHandler(
    Effect.fn("Cli.Journal.Status")(function* () {
      const enabled = yield* Journal.enabled
      yield* Display.log(
        `The journal is ${enabled ? `on. Trait changes are recorded in ${Journal.filename}.` : "off. Turn it on with `traits journal enable`."}`
      )
    })
  )
)
