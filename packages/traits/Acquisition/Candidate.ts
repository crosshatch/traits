import { Schema as S } from "effect"

import { Digest, WorkspacePath } from "../schema/index.ts"
import { Trait } from "../Trait/index.ts"

/** A trait file from outside the project's own files whose current definition has no ruling yet. */
export type Candidate = typeof Candidate.Type
export const Candidate = S.Struct({
  path: WorkspacePath.annotateKey({ description: "The workspace-relative path of the trait file." }),
  digest: Digest.Digest.annotateKey({
    description: "The digest of the definition the file holds now, which a ruling on it is recorded with."
  }),
  trait: Trait,
  previous: S.Literals(["enabled", "disabled"])
    .annotateKey({
      description:
        "The ruling recorded for an earlier definition of the file, which this one has replaced. Absent for a file no ruling was given on."
    })
    .pipe(S.optionalKey)
}).annotate({
  description: "A trait file from outside the project's own files whose current definition has no ruling yet."
})
