import { flow, Option, Schema as S } from "effect"
import { Flag, GlobalFlag } from "effect/cli"

import { UnpricedPolicy } from "../Allowance/index.ts"
import { UsdLimitFromString } from "../schema/Usd.ts"

const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const after = Flag.Literals("after", ["confirm"]).pipe(
  Flag.withDescription("Review violations for false positives with read access. Cannot be combined with fix flags."),
  optional
)

export const fixViolations = Flag.Boolean("fix-violations").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Fix source violations, dismiss false positives and verify the edits.")
)

export const fixInconclusives = Flag.Boolean("fix-inconclusives").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Clarify ambiguous trait wording and re-evaluate, after any violation fixes.")
)

export const loop = Flag.String("loop").pipe(
  Flag.withOptionalValue("unlimited"),
  Flag.withSchema(S.Union([S.Literal("unlimited"), S.NumberFromString.check(S.isInt(), S.isGreaterThan(0))])),
  Flag.map((limit) => (limit === "unlimited" ? Infinity : limit)),
  Flag.withMetavar("passes"),
  Flag.withDescription(
    "Repeat the selected fixes without a pass limit. Use --loop=N for up to N total passes. Requires --fix-violations or --fix-inconclusives."
  ),
  optional
)

export const base = Flag.String("base").pipe(
  Flag.withMetavar("ref"),
  Flag.withDescription(
    "The branch or commit the work will be merged into, such as main. Check changes since this ref."
  ),
  optional
)

export const unpriced = Flag.Literals("unpriced", UnpricedPolicy.literals).pipe(
  Flag.withDescription(
    "Save how to handle missing prices across worktrees. Default block stops further requests. With warn, only known costs count and actual charges may exceed the limit."
  ),
  optional
)

export const allowance = Flag.String("allowance").pipe(
  Flag.withSchema(UsdLimitFromString),
  Flag.withMetavar("usd"),
  Flag.withDescription(
    "Save a weekly USD limit shared across worktrees, such as 2.50. Use 0 to block spending or -1 for no limit. Provider-reported costs from the last seven days count. In-flight requests may exceed the limit. Required on the first run unless the terminal can prompt."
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
