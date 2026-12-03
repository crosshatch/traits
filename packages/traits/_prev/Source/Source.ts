import { type Effect, Data, type SchemaIssue } from "effect"

import type { Trait } from "../Trait/Trait.ts"
import type { TraitName } from "../Trait/TraitName.ts"
import type { Page } from "../util/Page.ts"
import type { RelativePath } from "../util/RelativePath.ts"
import type { JournalRecord } from "./JournalRecord.ts"
import type { SourceName } from "./SourceName.ts"

export interface Source {
  readonly list: () => Effect.Effect<Page<Trait>, SourceUnavailableError | TraitInvalidError>

  readonly get: (id: TraitName) => Effect.Effect<Trait, TraitNotFoundError | SourceUnavailableError | TraitInvalidError>

  readonly journal: (options?: {
    readonly traitName?: TraitName | undefined
  }) => Effect.Effect<ReadonlyArray<JournalRecord>, SourceUnavailableError>
}

export class SourceUnavailableError extends Data.TaggedError("SourceUnavailableError")<{
  readonly source: SourceName
}> {}

export class TraitInvalidError extends Data.TaggedError("TraitInvalidError")<{
  readonly source: SourceName
  readonly pathname: RelativePath
  readonly issue: SchemaIssue.Issue
}> {}

export class TraitNotFoundError extends Data.TaggedError("TraitNotFoundError")<{
  readonly traitName: TraitName
}> {}
