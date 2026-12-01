import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { isNotGitOptionPattern } from "./_common.ts"
import { GitCommitHash } from "./GitCommitHash.ts"

const isGitCommitHash = S.is(GitCommitHash)

export type GitRef = typeof GitRef.Type
export const GitRef = S.String.check(
  isNonBlankPattern,
  isNotGitOptionPattern,
  S.makeFilter((ref) => !isGitCommitHash(ref), {
    message: "Expected a branch or tag, not a full commit hash."
  }),
  S.isMaxLength(500)
).pipe(S.brand("traits/Git/GitRef"))
