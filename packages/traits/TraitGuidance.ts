import { Struct } from "effect"

import * as Trait from "./Trait.ts"

export type TraitGuidance = typeof TraitGuidance.Type
export const TraitGuidance = Trait.Trait.mapFields(Struct.pick(["assertion", "purpose", "body"]))
