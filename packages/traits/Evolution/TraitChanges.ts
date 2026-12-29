import { Schema as S } from "effect"

import { TraitProposal } from "./TraitProposal.ts"

/** The changes to traits put to the user together, each one adopted or skipped on its own. */
export type TraitChanges = typeof TraitChanges.Type
export const TraitChanges = S.Array(TraitProposal)
  .annotate({ description: "One to four changes to traits." })
  .check(S.isBetweenLength(1, 4))
