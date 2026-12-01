import { Context, type Effect } from "effect"

import type { Revision } from "../Revision.ts"
import type { RevisionNotFoundError } from "./RevisionNotFoundError.ts"
import type { SourceUnavailableError } from "./SourceUnavailableError.ts"
import type { SourceView } from "./SourceView.ts"

/** One source of traits, which offers its traits to read as it has them now and as they stood at any revision. */
export class Source extends Context.Service<
  Source,
  {
    /** The traits the source has now. For a directory that is the files as they stand, with any change not yet committed, read afresh each time, so a change shows as soon as it is made. For a repository whose ref is a full commit hash it is that commit. For one that follows a branch or tag it is the commit the source lock gives, and not whatever the branch or tag names by then. */
    readonly current: SourceView
    /** The traits as they stood at a revision, which never change. */
    readonly at: (revision: Revision) => Effect.Effect<SourceView, RevisionNotFoundError | SourceUnavailableError>
  }
>()("traits/Source") {}
