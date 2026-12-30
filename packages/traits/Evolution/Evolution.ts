import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"
import { Trait, TraitLocation } from "../Trait/index.ts"

/** A trait definition that replaces existing traits, saved beside them unless a directory is given. */
export type TraitReplacement = typeof TraitReplacement.Type
export const TraitReplacement = S.Struct({
  directory: WorkspacePath.check(
    S.makeFilter(
      (directory) => TraitLocation.isTraitDirectory(directory) || "Expected a directory whose name ends in traits.",
      {
        identifier: "TraitDirectory",
        title: "Trait directory",
        description: "A directory whose name ends in traits."
      }
    )
  )
    .annotateKey({
      description:
        "The workspace-relative trait directory, whose name ends in traits. Required for standalone additions. Edits, renames and splits inherit their location unless a destination is specified."
    })
    .pipe(S.optionalKey),
  trait: Trait
}).annotate({
  identifier: "TraitReplacement"
})
