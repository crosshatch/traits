import { Schema as S } from "effect"

export type GitCommitHash = typeof GitCommitHash.Type
export const GitCommitHash = S.String.check(
  S.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u, {
    message: "Expected a full commit hash: 40 or 64 lowercase hexadecimal characters."
  })
).pipe(S.brand("traits/Git/GitCommitHash"))
