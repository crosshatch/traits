import { Schema as S } from "effect"

import { GitCommitHash } from "../Git/GitCommitHash.ts"
import { GitRef } from "../Git/GitRef.ts"
import { GitUrl } from "../Git/GitUrl.ts"
import { SourceName } from "./SourceName.ts"

export type SourceLockEntry = typeof SourceLockEntry.Type
export const SourceLockEntry = S.Struct({
  url: GitUrl.annotateKey({
    description: "The repository the source was declared with when the revision was resolved."
  }),
  ref: GitRef.annotateKey({
    description:
      "The branch or tag the source was declared with when the revision was resolved; omitted when it was declared with none."
  }).pipe(S.optionalKey),
  revision: GitCommitHash.annotateKey({
    description: "The commit the declared branch or tag named when it was resolved, which the source is read at."
  })
}).annotate({
  description:
    "The exact commit one source that follows a branch or tag is read at, with the repository and the branch or tag it was resolved from. It holds while the source is still declared with both as they are here, and is resolved again once either differs."
})

export type SourceLock = typeof SourceLock.Type
export const SourceLock = S.Struct({
  sources: S.Record(SourceName, SourceLockEntry).annotateKey({
    description:
      "The entry of each source that follows a branch or tag, by the source's name. A source kept in a directory has none, being read as it stands, and nor has one whose ref is a full commit hash, which is exact already."
  })
}).annotate({
  description:
    "The exact commits a profile's sources that follow a branch or tag are read at, kept beside their declarations so that the same traits are read on every machine. A declaration says what is intended, such as a branch; the lock says which commit that was. It can always be made again from the declarations, by resolving them."
})
