import * as Flag from "effect/cli/Flag"
import * as GlobalFlag from "effect/cli/GlobalFlag"
import { flow } from "effect/Function"
import * as Option from "effect/Option"

export const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const dotenv = Flag.String("dotenv").pipe(
  Flag.withMetavar("file"),
  Flag.withDescription(
    "The .env file to read the model's credentials from, looked for from the current directory, then the workspace root, and then the root of the repository's main worktree; .env when omitted, which is passed over when there is none. A variable already set in the environment takes precedence."
  ),
  optional
)

export const snapshot = Flag.String("snapshot").pipe(
  Flag.withMetavar("directory"),
  Flag.withDescription(
    "Save the decisions of the database as a traits.sqlite in this directory when the run adds or changes any. The GitHub Action uses it to carry decisions from one run to the next."
  ),
  optional
)

export const Verbose = GlobalFlag.Setting("verbose")({
  flag: Flag.Boolean("verbose").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Show all assessed segments and scores, or saved tension dismissals and their reasons.")
  )
})
