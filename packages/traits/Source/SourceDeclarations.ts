import { Schema as S } from "effect"

import { SourceLocation } from "./SourceLocation.ts"
import { SourceName } from "./SourceName.ts"

export type SourceDeclarations = typeof SourceDeclarations.Type
export const SourceDeclarations = S.Record(SourceName, SourceLocation).annotate({
  description:
    "The trait sources a profile declares, by name, each as where its traits are kept. A location says what is intended, such as a branch, and not which commit that was when the traits were read."
})
