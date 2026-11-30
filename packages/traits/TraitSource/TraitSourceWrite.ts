import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"
import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { TraitSourceEntry } from "./TraitSourceEntry.ts"
import { TraitSourceRevision } from "./TraitSourceRevision.ts"

export type TraitSourceWrite = typeof TraitSourceWrite.Type
export const TraitSourceWrite = S.Struct({
  parent: TraitSourceRevision.annotateKey({
    description:
      "The revision the change was worked out against. The write is refused when the source has moved on from it, so that a change made meanwhile is not overwritten."
  }),
  puts: S.Array(TraitSourceEntry).annotateKey({
    description: "The traits to add, or to put in place of the ones that have their names."
  }),
  removes: S.Array(TraitName).annotateKey({
    description: "The traits to remove, by name, along with their geneses."
  }),
  message: S.String.check(isNonBlankPattern)
    .annotateKey({
      description:
        "What the change does and why, which becomes its commit message; worked out from the geneses when omitted."
    })
    .pipe(S.optionalKey)
}).annotate({
  description:
    "A change to a source's traits, made as a whole or not at all: an addition puts one trait, a deletion removes one, and a rename, a split, or a merge removes some and puts others, each new trait's genesis saying which it took scope from. Once made it is a commit."
})

export type TraitSourceWriteResult = typeof TraitSourceWriteResult.Type
export const TraitSourceWriteResult = S.TaggedUnion({
  Written: {
    revision: TraitSourceRevision.annotateKey({ description: "The revision the source is at now the change is made." })
  },
  Staged: {
    reference: S.String.check(isNonBlankPattern).annotateKey({
      description: "Where the change waits for approval, such as the URL of a pull request or the name of a branch."
    })
  }
}).annotate({
  description:
    "What became of a write, which the source decides: Written when the change is part of the source, Staged when it waits for approval and the source is as it was."
})
