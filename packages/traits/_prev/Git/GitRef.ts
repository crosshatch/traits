import { Schema as S, Predicate, pipe } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { isNotGitOptionPattern } from "../util/checks/isNotGitOptionPattern.ts"
import { GitCommitHash } from "./GitCommitHash.ts"

export type GitRef = typeof GitRef.Type
export const GitRef = S.String.check(
  isNonBlankPattern,
  isNotGitOptionPattern,
  S.makeFilter(pipe(GitCommitHash, S.is, Predicate.not), {
    message: "Expected a branch or tag, not a full commit hash."
  }),
  S.isMaxLength(500)
).pipe(S.brand("traits/Git/GitRef"))
