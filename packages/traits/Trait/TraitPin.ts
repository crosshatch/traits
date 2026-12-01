import { Schema as S } from "effect"

import { TraitDigest } from "./TraitDigest.ts"
import { TraitName } from "./TraitName.ts"

export type TraitPin = typeof TraitPin.Type
export const TraitPin = S.Struct({
  name: TraitName,
  digest: TraitDigest
})
