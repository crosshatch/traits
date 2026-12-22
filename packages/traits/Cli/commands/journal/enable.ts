import { Effect } from "effect"
import { Command } from "effect/cli"

import { Journal } from "../../../Evolution/index.ts"
import * as Display from "../../Display.ts"

export const enable = Command.make("enable").pipe(
  Command.withDescription(
    "Turns on the recording of trait changes in traits.journal, continuing the journal already there if there is one."
  ),
  Command.withHandler(
    Effect.fn("Cli.Journal.Enable")(function* () {
      const journal = yield* Journal.Journal
      yield* journal.enable
      yield* Display.log(`The journal is on. Commit ${Journal.filename} with the trait files it records.`)
    })
  )
)
