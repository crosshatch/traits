import { Data, type SchemaIssue } from "effect"

import type { TraitName } from "../Trait/TraitName.ts"
import type { RelativePath } from "../util/RelativePath.ts"
import type { SourceName } from "./SourceName.ts"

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
