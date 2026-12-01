import { Context, type Effect, Schema as S } from "effect"

import type { JournalRecord } from "./JournalRecord.ts"
import { Revision } from "./Revision.ts"
import type { Trait } from "./Trait/Trait.ts"
import { TraitName } from "./Trait/TraitName.ts"

/** One source of traits, which offers its traits to read as it has them now and as they stood at any revision. */
export class TraitSource extends Context.Service<
  TraitSource,
  {
    /** The traits the source has now. For a directory that is the files as they stand, with any change not yet committed, read afresh each time, so a change shows as soon as it is made. For a repository whose ref is a full commit hash it is that commit. For one that follows a branch or tag it is the commit the source lock gives, and not whatever the branch or tag names by then. */
    readonly current: TraitView
    /** The traits as they stood at a revision, which never change. */
    readonly at: (revision: Revision) => Effect.Effect<TraitView, RevisionNotFoundError | SourceUnavailableError>
  }
>()("traits/TraitSource") {}

/** A source's traits in one state, to read. Which state is settled by how the view was come by, so nothing read from it names a revision. */
export interface TraitView {
  /** Every trait in the view. */
  readonly all: Effect.Effect<ReadonlyArray<Trait>, SourceUnavailableError>
  /** The trait of this name. */
  readonly get: (traitName: TraitName) => Effect.Effect<Trait, TraitNotFoundError | SourceUnavailableError>
  /** The records of the changes agents made to the traits, as the journal holds them in this state, oldest first. */
  readonly journal: (options?: {
    /** Keeps only the records of changes that drew on or left a trait of this name. */
    readonly traitName?: TraitName
  }) => Effect.Effect<ReadonlyArray<JournalRecord>, SourceUnavailableError>
}

export class SourceUnavailableError extends S.TaggedError<SourceUnavailableError>()("SourceUnavailableError", {
  cause: S.Defect()
    .annotateKey({
      description:
        "The underlying failure, when there is one, such as the repository being unreachable or a file being unreadable."
    })
    .pipe(S.optionalKey)
}) {
  override get message() {
    return "The trait source could not be reached or read."
  }
}

export class RevisionNotFoundError extends S.TaggedError<RevisionNotFoundError>()("RevisionNotFoundError", {
  revision: Revision.annotateKey({ description: "The revision the source has no commit for." })
}) {
  override get message() {
    return `The trait source has no revision ${this.revision}.`
  }
}

export class TraitNotFoundError extends S.TaggedError<TraitNotFoundError>()("TraitNotFoundError", {
  traitName: TraitName.annotateKey({ description: "The name that no trait has where it was looked for." })
}) {
  override get message() {
    return `There is no trait named ${this.traitName}.`
  }
}
