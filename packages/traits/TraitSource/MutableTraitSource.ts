import { Context, type Effect, Schema as S } from "effect"

import type { TraitSourceUnavailableError } from "./TraitSource.ts"
import { TraitSourceRevision } from "./TraitSourceRevision.ts"
import type { TraitSourceWrite, TraitSourceWriteResult } from "./TraitSourceWrite.ts"

/** A trait source that takes changes. Whether a change lands at once or waits for approval is decided by the source: the caller neither chooses nor asks first. */
export class MutableTraitSource extends Context.Service<
  MutableTraitSource,
  {
    /** Makes a change to the source's traits as one commit, all or nothing. */
    readonly write: (
      write: TraitSourceWrite
    ) => Effect.Effect<TraitSourceWriteResult, TraitSourceConflictError | TraitSourceUnavailableError>
  }
>()("traits/TraitSource/MutableTraitSource") {}

export class TraitSourceConflictError extends S.TaggedError<TraitSourceConflictError>()("TraitSourceConflictError", {
  parent: TraitSourceRevision.annotateKey({ description: "The revision the refused change was worked out against." }),
  head: TraitSourceRevision.annotateKey({ description: "The revision the source had moved on to." })
}) {
  override get message() {
    return `The trait source moved on from revision ${this.parent} to ${this.head}; work the change out again against ${this.head}.`
  }
}
