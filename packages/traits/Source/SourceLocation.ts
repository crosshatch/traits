import { Effect, Schema as S } from "effect"

import { GitCommitHash } from "../Git/GitCommitHash.ts"
import { GitRef } from "../Git/GitRef.ts"
import { GitUrl } from "../Git/GitUrl.ts"
import { RelativePath } from "../util/RelativePath.ts"

const path = RelativePath.pipe(S.withDecodingDefaultKey(Effect.succeed("traits")))

export type SourceLocation = typeof SourceLocation.Type
export const SourceLocation = S.TaggedUnion({
  Local: { path },
  Git: {
    url: GitUrl,
    ref: S.Union([GitRef, GitCommitHash]).pipe(S.optionalKey),
    path
  }
})
