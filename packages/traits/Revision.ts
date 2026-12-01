import { Schema as S } from "effect"

import { isNonBlankPattern } from "./util/checks/isNonBlankPattern.ts"

export type Revision = typeof Revision.Type
export const Revision = S.String.check(isNonBlankPattern, S.isMaxLength(200))
  .pipe(S.brand("traits/Revision"))
  .annotate({
    description:
      "One committed state of a source's traits, by the ID of the commit that produced it, such as a Git commit hash. Traits changed since the last commit are in no revision. Its form belongs to the source: it is compared for equality and handed back to the source it came from, and means nothing to another."
  })
