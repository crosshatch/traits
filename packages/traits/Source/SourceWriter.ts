import { Context, type Effect } from "effect"

import type { SourceChange } from "./SourceChange.ts"
import type { SourceUnavailableError } from "./SourceUnavailableError.ts"
import type { TraitNotFoundError } from "./TraitNotFoundError.ts"

/** What changes a trait source's traits, for a source that takes changes, such as a directory of one's own or a checkout of a repository. A source that can only be read has none. */
export class SourceWriter extends Context.Service<
  SourceWriter,
  {
    /** Makes a change to the source's current traits, all or nothing, and leaves a journal record for each of its operations beside them. It commits nothing: the changed traits and the records become a revision when the source's files are next committed, which is not done here. It is refused when it removes a trait the source does not have. */
    readonly write: (change: SourceChange) => Effect.Effect<void, TraitNotFoundError | SourceUnavailableError>
  }
>()("traits/Source/SourceWriter") {}
