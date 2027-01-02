import * as S from "effect/Schema"

import { WorkspaceDirectory } from "../schema/index.ts"
import { Trait } from "../Trait/index.ts"

/** A trait definition that replaces existing traits, saved beside them unless a directory is given. */
export type TraitReplacement = typeof TraitReplacement.Type
export const TraitReplacement = S.Struct({
  directory: WorkspaceDirectory.annotateKey({
    description:
      "The workspace-relative directory where the .trait file is saved (use . for the workspace root). Required for standalone additions. Edits, renames and splits inherit their location unless a destination is specified."
  }).pipe(S.optionalKey),
  trait: Trait
}).annotate({
  identifier: "TraitReplacement"
})
