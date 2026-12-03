import { Schema as S } from "effect"

import { SourceLocation } from "./SourceLocation.ts"
import { SourceName } from "./SourceName.ts"

export type SourceDeclarations = typeof SourceDeclarations.Type
export const SourceDeclarations = S.Record(SourceName, SourceLocation)
