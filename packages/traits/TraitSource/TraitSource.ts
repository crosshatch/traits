import { Context, type Effect, Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"
import type { TraitSourceChanges } from "./TraitSourceChanges.ts"
import type { TraitSourceCommit } from "./TraitSourceCommit.ts"
import type { TraitSourceEntry } from "./TraitSourceEntry.ts"
import { TraitSourceRevision } from "./TraitSourceRevision.ts"

/** One source of traits, to read as it stands or as it stood at any revision. Every backend has a history of commits: one without its own keeps a linear history. */
export class TraitSource extends Context.Service<
  TraitSource,
  {
    /** The revision the source is at now. */
    readonly head: Effect.Effect<TraitSourceRevision, TraitSourceUnavailableError>
    /** Every trait the source holds, at a revision or at the head when omitted. */
    readonly all: (
      at?: TraitSourceRevision
    ) => Effect.Effect<ReadonlyArray<TraitSourceEntry>, TraitSourceRevisionNotFoundError | TraitSourceUnavailableError>
    /** The trait of this name, at a revision or at the head when omitted. */
    readonly get: (
      traitName: TraitName,
      at?: TraitSourceRevision
    ) => Effect.Effect<
      TraitSourceEntry,
      TraitSourceTraitNotFoundError | TraitSourceRevisionNotFoundError | TraitSourceUnavailableError
    >
    /** The commits leading up to a revision, newest first. */
    readonly log: (options?: {
      /** The revision to start from; the head when omitted. */
      readonly from?: TraitSourceRevision
      /** Keeps only the commits that changed the trait of this name. */
      readonly traitName?: TraitName
      /** The most commits to return; every one when omitted. */
      readonly limit?: number
    }) => Effect.Effect<
      ReadonlyArray<TraitSourceCommit>,
      TraitSourceRevisionNotFoundError | TraitSourceUnavailableError
    >
    /** What differs in the traits between an earlier revision and a later one. */
    readonly changes: (
      from: TraitSourceRevision,
      to: TraitSourceRevision
    ) => Effect.Effect<TraitSourceChanges, TraitSourceRevisionNotFoundError | TraitSourceUnavailableError>
  }
>()("traits/TraitSource/TraitSource") {}

export class TraitSourceUnavailableError extends S.TaggedError<TraitSourceUnavailableError>()(
  "TraitSourceUnavailableError",
  {
    cause: S.Defect()
      .annotateKey({
        description:
          "The underlying failure, when there is one, such as the repository being unreachable or a file being unreadable."
      })
      .pipe(S.optionalKey)
  }
) {
  override get message() {
    return "The trait source could not be reached or read."
  }
}

export class TraitSourceRevisionNotFoundError extends S.TaggedError<TraitSourceRevisionNotFoundError>()(
  "TraitSourceRevisionNotFoundError",
  {
    revision: TraitSourceRevision.annotateKey({ description: "The revision the source has no commit for." })
  }
) {
  override get message() {
    return `The trait source has no revision ${this.revision}.`
  }
}

export class TraitSourceTraitNotFoundError extends S.TaggedError<TraitSourceTraitNotFoundError>()(
  "TraitSourceTraitNotFoundError",
  {
    traitName: TraitName.annotateKey({ description: "The name that no trait of the source has at the revision." }),
    revision: TraitSourceRevision.annotateKey({ description: "The revision the trait was looked for at." })
  }
) {
  override get message() {
    return `The trait source has no trait named ${this.traitName} at revision ${this.revision}.`
  }
}
