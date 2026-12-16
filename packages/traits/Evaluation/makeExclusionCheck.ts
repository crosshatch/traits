import { Function } from "effect"

import type { Input } from "../Input/index.ts"
import * as GlobPatterns from "../schema/GlobPatterns.ts"
import * as RegexPatterns from "../schema/RegexPatterns.ts"
import type { Trait } from "../Trait/index.ts"
import { TraitEvaluation } from "./TraitEvaluation.ts"

const { Excluded } = TraitEvaluation.cases

/** Prepare the trait's filters once, then check each input against them. */
export const makeExclusionCheck = ({ path, content }: Trait) => {
  const matchesPath = path === undefined ? Function.constTrue : GlobPatterns.matcher(path)
  const matchesContent = content === undefined ? Function.constTrue : RegexPatterns.matcher(content)
  return (input: Input): typeof Excluded.Type | undefined => {
    if (!matchesPath(input.path)) {
      return Excluded.make({ by: "path" })
    }
    if (!matchesContent(input.content)) {
      return Excluded.make({ by: "content" })
    }
    return undefined
  }
}
