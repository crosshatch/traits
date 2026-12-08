import { Schema as S, Struct } from "effect"

import { GitCommitHash } from "../Git/GitCommitHash.ts"
import { SourceLocation } from "./SourceLocation.ts"
import { SourceName } from "./SourceName.ts"

export type SourceDeclaration = typeof SourceDeclaration.Type
export const SourceDeclaration = S.Struct({
  name: SourceName,
  location: SourceLocation
}).annotate({
  description: "A declared source: the name it is given, and where its traits are kept."
})

export type Source = typeof Source.Type
export const Source = SourceDeclaration.mapFields(
  Struct.assign({
    commit: GitCommitHash.annotateKey({
      description:
        "The commit a Git source is read at: its ref when that is a full hash, or else the commit its lock entry gives. Omitted for a local source, and for a Git source that has not been resolved yet."
    }).pipe(S.optionalKey)
  })
).annotate({
  description: "A declared source, with the commit it is read at."
})
