import { Schema as S } from "effect"

import { Digest, WorkspacePath } from "../schema/index.ts"
import { TraitLocation } from "../Trait/index.ts"

export const directory = WorkspacePath.check(
  S.makeFilter(
    (directory) => TraitLocation.isTraitDirectory(directory) || "Expected a directory whose name ends in traits.",
    {
      identifier: "TraitDirectory",
      title: "Trait directory",
      description: "A directory whose name ends in traits."
    }
  )
).annotateKey({
  description:
    "The workspace-relative trait directory, whose name ends in traits. Required for standalone additions. Edits, renames and splits inherit their location unless a destination is specified."
})

export const digests = S.Struct({
  /** Digest stored in the journal. */
  expected: Digest.Digest.annotateKey({ description: "Digest stored in the journal." }),
  /** Digest computed from the stored content. */
  actual: Digest.Digest.annotateKey({ description: "Digest computed from the stored content." })
})
