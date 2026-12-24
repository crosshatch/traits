import { Function, Option } from "effect"

import type * as Input from "../Input/index.ts"
import { GlobPatterns, RegexPatterns } from "../schema/index.ts"
import type * as Trait from "../Trait/index.ts"

/** A trait with an assertion to assess, and the filters that decide which files it is assessed against. A trait without an assertion only offers guidance, so there is nothing to assess. */
export const make = (resolved: Input.ResolvedFile<Trait.Trait>) => {
  const { assertion, path, content } = resolved.content
  return assertion === undefined
    ? Option.none()
    : Option.some({
        resolved,
        matchesPath: path === undefined ? Function.constTrue : GlobPatterns.matcher(path),
        matchesContent: content === undefined ? Function.constTrue : RegexPatterns.matcher(content)
      })
}
