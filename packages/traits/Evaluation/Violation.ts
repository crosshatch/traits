import { Schema as S } from "effect"

import { Location } from "../schema/Location.ts"
import * as Trait from "../Trait.ts"

export type Violation = typeof Violation.Type
export const Violation = S.Struct({
  trait: Trait.TraitName,
  /** Omitted when the violation applies to the whole file. */
  location: S.optionalKey(Location)
})
