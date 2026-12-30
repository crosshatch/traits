import * as Argument from "effect/cli/Argument"
import * as Command from "effect/cli/Command"
import * as Flag from "effect/cli/Flag"

import { lazyDefault } from "../../../util/lazyDefault.ts"
import { dotenv, snapshot, Verbose } from "../../Flags.ts"

const params = {
  paths: Argument.String("path").pipe(
    Argument.variadic(),
    Argument.withDescription(
      "Check only these files: paths or globs relative to the current directory, where a directory stands for everything under it. They narrow the files the project selects, so a file that include leaves out or exclude removes stays unchecked. Quote a glob to keep the shell from expanding it."
    )
  ),
  trait: Flag.String("trait").pipe(
    Flag.atLeast(0),
    Flag.withMetavar("path"),
    Flag.withDescription(
      "Check only against these trait files: a path or glob relative to the current directory, where a directory stands for everything under it. Repeat it to select more. Fails when one matches no trait file."
    )
  ),
  review: Flag.Boolean("review").pipe(
    Flag.withDefault(false),
    Flag.withDescription(
      "Have the agent review suspicions for false positives and dismiss the ones it confirms. It edits no files."
    )
  ),
  frozen: Flag.Boolean("frozen").pipe(
    Flag.withDefault(false),
    Flag.withDescription(
      "Fail before checking when a trait from outside the project awaits review or cannot be read, or a ruling on one no longer applies, as in CI, where traits-lock.json should already hold a ruling on every such trait and no others."
    )
  ),
  snapshot,
  dotenv
}

export type Args = Command.Command.Config.Infer<typeof params>

export const check = Command.make("check", params).pipe(
  Command.withShortDescription("Check files against traits and report suspicions."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. Paths and --trait narrow one run to some files and some traits. Exits with 1 when a suspicion is found or traits contradict each other, 2 when something could not be assessed or the agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid, the traits fail the integrity check or --frozen finds undecided traits, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
  ),
  Command.withHandler(lazyDefault(() => import("./handle.ts"))),
  Command.withGlobalFlags([Verbose])
)
