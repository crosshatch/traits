import { Schema as S } from "effect"
import { Command, Flag } from "effect/cli"

import { allowance, dotenv, optional, unpriced, Verbose } from "../../Flags.ts"
import * as Handler from "../../Handler.ts"

const flags = {
  review: Flag.Boolean("review").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Review suspicions for false positives with read access. Cannot be combined with fix flags.")
  ),
  allowance,
  unpriced,
  dotenv,
  fixUncertain: Flag.Boolean("fix-uncertain").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Clarify ambiguous trait wording and recheck, after any violation fixes.")
  ),
  fixViolations: Flag.Boolean("fix-violations").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Fix source violations, dismiss false positives and verify the edits.")
  ),
  loop: Flag.String("loop").pipe(
    Flag.withOptionalValue("unlimited"),
    Flag.withSchema(S.Union([S.Literal("unlimited"), S.NumberFromString.check(S.isInt(), S.isGreaterThan(0))])),
    Flag.map((limit) => (limit === "unlimited" ? Infinity : limit)),
    Flag.withMetavar("passes"),
    Flag.withDescription(
      "Repeat the selected fixes without a pass limit. Use --loop=N for up to N total passes. Requires --fix-violations or --fix-uncertain."
    ),
    optional
  )
}

export type Args = Command.Command.Config.Infer<typeof flags>

export const check = Command.make("check", flags).pipe(
  Command.withShortDescription("Check files against traits and report suspicions."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. With --fix-uncertain, validated refinements and their reasons are recorded in traits.journal when the journal is on. Exits with 1 when a suspicion is found or traits contradict each other, 2 when something could not be assessed or the agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid or the traits fail the integrity check, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
  ),
  Command.withHandler(Handler.lazy(() => import("./handle.ts"))),
  Command.withGlobalFlags([Verbose])
)
