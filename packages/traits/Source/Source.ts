import { Schema as S, type Effect } from "effect"

import type { Trait } from "../Trait/Trait.ts"
import { TraitName } from "../Trait/TraitName.ts"
import { RelativePath } from "../util/RelativePath.ts"
import type { JournalRecord } from "./JournalRecord.ts"
import type { SourceChange } from "./SourceChange.ts"
import { SourceName } from "./SourceName.ts"

export interface Source {
  readonly all: Effect.Effect<ReadonlyArray<Trait>, SourceUnavailableError | TraitInvalidError>
  readonly get: (
    traitName: TraitName
  ) => Effect.Effect<Trait, TraitNotFoundError | SourceUnavailableError | TraitInvalidError>
  readonly journal: (options?: {
    readonly traitName?: TraitName | undefined
  }) => Effect.Effect<ReadonlyArray<JournalRecord>, SourceUnavailableError>
  readonly write?:
    | ((change: SourceChange) => Effect.Effect<void, TraitNotFoundError | SourceUnavailableError>)
    | undefined
}

export class SourceUnavailableError extends S.TaggedError<SourceUnavailableError>()("SourceUnavailableError", {
  source: SourceName,
  cause: S.Defect().pipe(S.optionalKey)
}) {
  override get message() {
    return `The trait source ${this.source} could not be reached or read.`
  }
}

export class TraitInvalidError extends S.TaggedError<TraitInvalidError>()("TraitInvalidError", {
  source: SourceName,
  file: RelativePath,
  issue: S.String
}) {
  override get message() {
    return `The trait file ${this.file} in source ${this.source} does not decode: ${this.issue}`
  }
}

export class TraitNotFoundError extends S.TaggedError<TraitNotFoundError>()("TraitNotFoundError", {
  traitName: TraitName
}) {
  override get message() {
    return `There is no trait named ${this.traitName}.`
  }
}
