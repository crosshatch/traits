import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { TraitSourceRevision } from "./TraitSourceRevision.ts"

export type TraitSourceCommit = typeof TraitSourceCommit.Type
export const TraitSourceCommit = S.Struct({
  revision: TraitSourceRevision,
  parents: S.Array(TraitSourceRevision).annotateKey({
    description:
      "The revisions this commit was made on top of: none for a source's first commit, and more than one for a merge."
  }),
  message: S.String.annotateKey({ description: "What the commit did and why, as its author wrote it." }),
  author: S.String.check(isNonBlankPattern)
    .annotateKey({
      description: "Who made the commit, as the source names them; omitted when the source does not record it."
    })
    .pipe(S.optionalKey),
  committedAt: S.DateTimeUtcFromString.annotateKey({ description: "When the commit was made." })
}).annotate({
  description:
    "One commit in a source's history: a change to its traits, made as a whole. What it changed is found by comparing its revision with a parent's."
})
