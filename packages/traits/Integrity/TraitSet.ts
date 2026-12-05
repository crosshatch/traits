import { Context } from "effect"

import type { RetiredTrait } from "../Trait/RetiredTrait.ts"
import type { Trait } from "../Trait/Trait.ts"

export interface Located<A> {
  readonly path: string
  readonly trait: A
}

/** The traits as they are now, in force and retired, with what is wrong with the files they were read from. */
export class TraitSet extends Context.Service<
  TraitSet,
  {
    readonly active: ReadonlyArray<Located<Trait>>
    readonly retired: ReadonlyArray<Located<RetiredTrait>>
    readonly problems: ReadonlyArray<string>
  }
>()("traits/Integrity/TraitSet") {}
