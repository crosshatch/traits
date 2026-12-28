import { Schema as S } from "effect"

import { Digest, WorkspacePath } from "../schema/index.ts"

/** A ruling on one trait file from outside the project's own files, on the definition it names or, when it names none, on the one the file holds. */
export type Ruling = typeof Ruling.Type
export const Ruling = S.Struct({
  path: WorkspacePath.annotateKey({ description: "The workspace-relative path of the trait file the ruling is on." }),
  digest: Digest.Digest.annotateKey({
    description:
      "The digest of the definition the ruling was given on, which is refused when the file no longer holds that definition. When omitted, the ruling is on the definition the file holds now."
  }).pipe(S.optionalKey),
  enabled: S.Boolean.annotateKey({
    description: "Whether the trait is checked against. False disables it, which leaves it out."
  })
}).annotate({
  description:
    "A ruling on one trait file from outside the project's own files, on the definition it names or, when it names none, on the one the file holds."
})
