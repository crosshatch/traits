import { Effect, flow, Option, Schema as S } from "effect"
import { Flag, Prompt } from "effect/cli"

import { Budget } from "../Budget/index.ts"

const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const after = Flag.Literals("after", ["confirm"]).pipe(
  Flag.withDescription("Review violations for false positives with read access. Cannot be combined with fix flags."),
  optional
)

export const fixViolations = Flag.Boolean("fix-violations").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Fix source violations, dispute false positives and verify the edits.")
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

export const budget = Flag.Finite("budget").pipe(
  Flag.withSchema(Budget),
  Flag.withMetavar("dollars"),
  Flag.withDescription(
    "The spend, in US dollars, after which the check asks the model nothing more. Requests already under way are finished, so it may cost somewhat more. What is not asked is left not assessed. Asked for when omitted in an interactive terminal, and required otherwise."
  ),
  Flag.withFallbackPrompt(
    Prompt.Number({
      message: "Budget for this evaluation, in US dollars",
      validate: flow(
        S.decodeEffect(Budget),
        Effect.mapError(({ message }) => message)
      )
    })
  )
)

export const dotenv = Flag.String("dotenv").pipe(
  Flag.withMetavar("file"),
  Flag.withDescription(
    "The .env file to read the model's credentials from, looked for from the current directory, then the workspace root, and then the root of the repository's main worktree; .env when omitted, which is passed over when there is none. A variable already set in the environment takes precedence."
  ),
  optional
)

export const verbose = Flag.Boolean("verbose").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Show detailed output.")
)
