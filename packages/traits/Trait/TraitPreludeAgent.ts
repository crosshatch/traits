import { Schema as S } from "effect"

import { isKebabCaseIdPattern } from "../util/checks/isKebabCaseIdPattern.ts"

/** The kebab-case name a workspace gives an agent that carries out preludes, starting with a letter, such as claude. The name default is the agent configured under prelude. */
export type TraitPreludeAgent = typeof TraitPreludeAgent.Type
export const TraitPreludeAgent = S.String.check(isKebabCaseIdPattern)
  .pipe(S.brand("traits/TraitPreludeAgent"))
  .annotate({
    description:
      "The kebab-case name a workspace gives an agent that carries out preludes, starting with a letter, such as claude. The name default is the agent configured under prelude."
  })

/** The name of the agent configured under prelude, which carries out the prelude of a trait that names no agent. */
export const defaultPreludeAgent = TraitPreludeAgent.make("default")
