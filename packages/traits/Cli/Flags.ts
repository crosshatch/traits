import { flow, Option, Schema as S } from "effect"
import { Argument, Flag } from "effect/cli"

import { GlobPattern } from "../schema/GlobPatterns.ts"
import { Threshold } from "../schema/Threshold.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

const optional = flow(Flag.optional, Flag.map(Option.getOrUndefined))

export const agent = Flag.Literals("agent", TraitsConfig.AgentPreset.literals).pipe(
  Flag.withDescription("Override the configured agent for this evaluation."),
  optional
)

export const fix = Flag.Boolean("fix").pipe(
  Flag.withDescription("After evaluation, run a separate agent to fix any trait violations."),
  Flag.withDefault(false)
)

export const threshold = Flag.Finite("threshold").pipe(
  Flag.withSchema(Threshold),
  Flag.withDescription(
    "The probability, from 0 to 1, at or above which a trait applies to what is checked, and below which its assertion counts as violated."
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
  Flag.withSchema(S.Finite.check(S.isGreaterThan(0))),
  Flag.withMetavar("dollars"),
  Flag.withDescription(
    "The spend, in US dollars, after which the check asks the model nothing more. Requests already under way are finished, so it may cost somewhat more. What is not asked is left not assessed."
  ),
  optional
)

export const config = Flag.String("config").pipe(
  Flag.withMetavar("file"),
  Flag.withDescription(
    "The Traits configuration file, relative to the project root or given as an absolute path. Defaults to traits.json."
  ),
  Flag.withDefault("traits.json")
)

export const dotenv = Flag.String("dotenv").pipe(
  Flag.withMetavar("file"),
  Flag.withDescription(
    "The .env file to read the model's credentials from, looked for from the current directory, then the workspace root, and then the root of the repository's main worktree; .env when omitted, which is passed over when there is none. A variable already set in the environment takes precedence."
  ),
  optional
)

export const traitsNames = Argument.String("traits").pipe(
  Argument.withSchema(Trait.TraitName),
  Argument.withDescription(
    "The traits to check, by name. With neither traits nor --selection, the traits of the selection named default in traits.json."
  ),
  Argument.atLeast(0)
)

export const paths = Flag.String("path").pipe(
  Flag.withSchema(GlobPattern),
  Flag.withDescription(
    "A glob pattern, relative to the repository root, for the files to check. May be given more than once."
  ),
  Flag.atLeast(0)
)
