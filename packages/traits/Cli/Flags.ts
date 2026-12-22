import { flow, Option } from "effect"
import { Flag, GlobalFlag } from "effect/cli"

import { UnpricedPolicy } from "../Allowance/index.ts"

export const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const unpriced = Flag.Literals("unpriced", UnpricedPolicy.literals).pipe(
  Flag.withDescription(
    "Save how to handle missing prices across worktrees. Default block stops further requests. With warn, only known costs count and actual charges may exceed the limit."
  ),
  optional
)

export const dotenv = Flag.String("dotenv").pipe(
  Flag.withMetavar("file"),
  Flag.withDescription(
    "The .env file to read the model's credentials from, looked for from the current directory, then the workspace root, and then the root of the repository's main worktree; .env when omitted, which is passed over when there is none. A variable already set in the environment takes precedence."
  ),
  optional
)

export const Verbose = GlobalFlag.Setting("verbose")({
  flag: Flag.Boolean("verbose").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Show every assessed segment, its scores and any dismissal reason.")
  )
})
