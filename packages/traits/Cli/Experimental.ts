import { Array } from "effect"
import { Command } from "effect/cli"

import * as Display from "./Display.ts"

const labelled = (description: string | undefined) =>
  Array.join(description === undefined ? ["[experimental]"] : ["[experimental]", description], " ")

/** Warn on stderr that a feature may change or disappear, naming it the way the user reaches it, such as `traits journal`. */
export const warn = (feature: string) =>
  Display.warning(`${feature} is experimental. It may change or be removed in any release.`)

/**
 * Mark a command experimental: its help says so, and running it or one of its subcommands warns first. Apply it after
 * the command's descriptions and subcommands are set.
 */
export const command = <const Name extends string, Input, ContextInput, E, R>(
  self: Command.Command<Name, Input, ContextInput, E, R>
) =>
  self.pipe(
    Command.withShortDescription(labelled(self.shortDescription ?? self.description)),
    Command.withDescription(labelled(self.description)),
    Command.provideEffectDiscard(warn(`\`traits ${self.name}\``))
  )
