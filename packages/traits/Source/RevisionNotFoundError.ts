import { Schema as S } from "effect"

import { Revision } from "../Revision.ts"

export class RevisionNotFoundError extends S.TaggedError<RevisionNotFoundError>()("RevisionNotFoundError", {
  revision: Revision.annotateKey({ description: "The revision the source has no commit for." })
}) {
  override get message() {
    return `The trait source has no revision ${this.revision}.`
  }
}
