import { Console, Effect, FileSystem, Path, Runtime, Schema as S } from "effect"
import { CliError, Command, Flag, Prompt } from "effect/cli"

import { Journal } from "../../../Evolution/index.ts"
import { GitRoot } from "../../../Git/index.ts"
import * as CliUtil from "../../CliUtil.ts"
import * as Display from "../../Display.ts"

export class DisableRequiresConfirmationError extends S.TaggedError<
  DisableRequiresConfirmationError,
  { readonly brand: unique symbol }
>()("DisableRequiresConfirmationError", {}) {
  override readonly [CliError.userMessage] = `Turning the journal off deletes ${Journal.filename}. Pass --yes to confirm when there is no prompt to answer.`
  override readonly [Runtime.errorExitCode] = 3
}

export const disable = Command.make("disable", {
  yes: Flag.Boolean("yes").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Delete traits.journal without asking for confirmation.")
  )
}).pipe(
  Command.withDescription(
    "Turns off the recording of trait changes and deletes traits.journal from this checkout, after asking for confirmation when the file exists. Versions and reasons that were never committed are lost."
  ),
  Command.withHandler(
    Effect.fn("Cli.Journal.Disable")(function* (args) {
      const { root } = yield* GitRoot
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const exists = yield* fs.exists(path.join(root, Journal.filename))
      if (!exists) {
        const enabled = yield* Journal.enabled
        if (!enabled) {
          return yield* Display.log("The journal is already off.")
        }
        yield* Journal.disable
        return yield* Display.log("The journal is off.")
      }
      if (!args.yes) {
        const canPrompt = yield* CliUtil.canPrompt
        if (!canPrompt) {
          return yield* DisableRequiresConfirmationError.make({})
        }
        yield* Display.warning(
          `Turning the journal off deletes ${Journal.filename}, which holds every recorded version of the traits and the reason for each change. Only what is committed can be recovered, from Git.`
        )
        const confirmed = yield* Prompt.Confirm({
          message: `Delete ${Journal.filename} and turn the journal off?`,
          initial: false
        }).pipe(
          Prompt.run,
          Effect.catchTags({ QuitError: () => Console.log("").pipe(Effect.andThen(Effect.interrupt)) })
        )
        if (!confirmed) {
          return yield* Display.log(`Kept ${Journal.filename}. The journal is unchanged.`)
        }
      }
      yield* Journal.disable
      yield* Display.log(`The journal is off. Deleted ${Journal.filename}.`)
    })
  )
)
