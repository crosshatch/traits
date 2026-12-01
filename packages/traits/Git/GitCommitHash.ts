import { Schema as S } from "effect"

export type GitCommitHash = typeof GitCommitHash.Type
export const GitCommitHash = S.String.check(
  S.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u, {
    message: "Expected a full commit hash: 40 or 64 lowercase hexadecimal characters."
  })
).annotate({
  description: "A commit of a Git repository, by its full hash, which names that commit and no other."
})
