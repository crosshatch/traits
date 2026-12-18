import { Effect, flow, Option, Schema as S } from "effect"
import { Flag, Prompt } from "effect/cli"

import { Budget } from "../Budget/index.ts"

const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const after = Flag.Literals("after", ["confirm", "fix"]).pipe(
  Flag.withDescription(
    "Review violations with the configured agent. Use confirm to check for false positives with read access. Use fix to also edit files and verify changes with the remaining budget. Both modes send agent stdout to the decision model to extract disputes using the evaluation budget."
  ),
  optional
)

export const base = Flag.String("base").pipe(
  Flag.withMetavar("ref"),
  Flag.withDescription(
    "The branch or commit the work will be merged into, such as main. Only what changed since it is checked, and the traits are checked for integrity against it: names it has held stay valid in lineages, and traits revised since it must say why. Everything is checked when omitted, and revisions are not."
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
