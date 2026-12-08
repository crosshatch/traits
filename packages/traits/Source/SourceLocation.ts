import { Effect, Schema as S } from "effect"

import { GitCommitHash } from "../Git/GitCommitHash.ts"
import { GitRef } from "../Git/GitRef.ts"
import { GitUrl } from "../Git/GitUrl.ts"
import { RelativePath } from "../util/RelativePath.ts"

const path = RelativePath.annotateKey({
  description:
    "The directory of trait files, relative to the directory or repository of the configuration that declares the source; traits when omitted, and . for that directory itself."
}).pipe(S.withDecodingDefaultKey(Effect.succeed("traits")))

export type SourceLocation = typeof SourceLocation.Type
export const SourceLocation = S.TaggedUnion({
  Local: { path },
  Git: {
    url: GitUrl,
    ref: S.Union([GitRef, GitCommitHash])
      .annotateKey({
        description:
          "The branch, the tag, or the commit by its full hash to take the traits from; the repository's default branch when omitted. A full hash names one commit for good, and the source is read at it. A branch or tag can come to name another commit, so the commit it named when it was resolved is kept in the source lock."
      })
      .pipe(S.optionalKey),
    path
  }
}).annotate({
  description:
    "Where a source's traits are kept: a directory on this machine, or a directory of a Git repository. A Git source whose ref is a full commit hash is exact as declared. Any other follows a branch or tag, and has an entry in the source lock."
})
