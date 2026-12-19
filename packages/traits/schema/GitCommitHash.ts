import { Schema as S } from "effect"

/** A full lowercase SHA-1 or SHA-256 Git commit hash. */
export type GitCommitHash = typeof GitCommitHash.Type
export const GitCommitHash = S.String.check(
  S.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u, {
    message: "Expected a full lowercase Git commit hash."
  })
).pipe(S.brand("traits/schema/GitCommitHash"))
