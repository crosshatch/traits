import { Schema as S } from "effect"

import { TraitSourceLocation } from "./TraitSourceLocation.ts"
import { TraitSourceName } from "./TraitSourceName.ts"
import { TraitSourceScope } from "./TraitSourceScope.ts"

export type TraitSourceDeclaration = typeof TraitSourceDeclaration.Type
export const TraitSourceDeclaration = S.Struct({
  location: TraitSourceLocation,
  scope: TraitSourceScope
}).annotate({
  description:
    "A trait source as a profile declares it: where its traits are kept and whose they are. It says what is intended, such as a branch, and not which commit that was when the traits were read."
})

export type TraitSourceDeclarations = typeof TraitSourceDeclarations.Type
export const TraitSourceDeclarations = S.Record(TraitSourceName, TraitSourceDeclaration).annotate({
  description: "The trait sources a profile declares, by name."
})
