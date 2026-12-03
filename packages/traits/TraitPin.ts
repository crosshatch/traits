import { Schema as S } from "effect"

import { TraitDigest } from "./Trait/TraitDigest.ts"
import { TraitName } from "./Trait/TraitName.ts"

export type TraitPin = typeof TraitPin.Type
export const TraitPin = S.Struct({
  name: TraitName,
  digest: TraitDigest
}).annotate({
  description:
    "A trait as it stood: its name, and the digest of its content then. It stays true of that content under any history, and no longer matches a trait that has been changed since."
})
