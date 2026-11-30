import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitSourceRevision = typeof TraitSourceRevision.Type
export const TraitSourceRevision = S.String.check(isNonBlankPattern, S.isMaxLength(200))
  .pipe(S.brand("traits/TraitSourceRevision"))
  .annotate({
    description:
      "One state of a source's traits, by the ID of the commit that produced it, such as a Git commit hash. Its form belongs to the source: it is compared for equality and handed back to the source it came from, and means nothing to another."
  })
