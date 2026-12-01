import type { Effect } from "effect"

import type { Trait } from "../Trait/Trait.ts"
import type { TraitName } from "../Trait/TraitName.ts"
import type { JournalRecord } from "./JournalRecord.ts"
import type { SourceUnavailableError } from "./SourceUnavailableError.ts"
import type { TraitNotFoundError } from "./TraitNotFoundError.ts"

/** A source's traits in one state, to read. Which state is settled by how the view was come by, so nothing read from it names a revision. */
export interface SourceView {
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
