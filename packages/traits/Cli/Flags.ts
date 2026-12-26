import { flow, Option } from "effect"
import { Flag, GlobalFlag } from "effect/cli"

import { UnpricedPolicy } from "../Allowance/index.ts"
import { Money } from "../schema/index.ts"

export const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const allowance = Flag.String("allowance").pipe(
  Flag.withSchema(Money.UsdLimitFromString),
  Flag.withMetavar("usd"),
  Flag.withDescription(
    "Save a weekly USD limit shared across worktrees, such as 2.50. Use 0 to block spending or -1 for no limit. Provider-reported costs from the last seven days count. In-flight requests may exceed the limit. Required on the first run unless the terminal can prompt."
  ),
  optional
)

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
    Flag.withDescription("Show all assessed segments and scores, or saved tension dismissals and their reasons.")
  )
})
