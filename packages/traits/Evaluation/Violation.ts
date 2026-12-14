import { Schema as S } from "effect"

import * as Trait from "../Trait.ts"
import { Location } from "../util/schema/Location.ts"

export type Violation = typeof Violation.Type
export const Violation = S.Struct({
  trait: Trait.TraitName,
  /** Omitted when the violation applies to the whole file. */
  location: S.optionalKey(Location)
})
