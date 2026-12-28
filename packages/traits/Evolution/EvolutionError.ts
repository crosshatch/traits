import { Schema as S } from "effect"

import { WorkspaceDirectory, WorkspacePath } from "../schema/index.ts"
import * as CauseUtil from "../util/CauseUtil.ts"

/** Why a change to trait files was rejected or could not be applied. */
export type EvolutionErrorReason = typeof EvolutionErrorReason.Type
export const EvolutionErrorReason = S.TaggedUnion({
  DuplicateBefore: {},
  OverlappingProposals: { path: WorkspacePath },
  StaleApproval: {},
  UnknownTrait: { path: WorkspacePath },
  UnreadableTrait: { path: WorkspacePath, cause: S.Defect() },
  IrregularFile: { path: WorkspacePath },
  ChangedBeforeRefinement: { path: WorkspacePath },
  AmbiguousReplacement: { name: S.String },
  MissingDirectory: { name: S.String },
  InvalidDirectory: { directory: WorkspaceDirectory },
  MissingParent: { directory: WorkspaceDirectory },
  IrregularDirectory: { directory: WorkspaceDirectory },
  DuplicateReplacement: { path: WorkspacePath },
  AlreadyExists: { path: WorkspacePath },
  ChangedWhileEditing: { path: WorkspacePath },
  Unreachable: { path: WorkspacePath }
})

/** A set of trait files could not be replaced as asked. */
export class EvolutionError extends S.TaggedError<EvolutionError, { readonly brand: unique symbol }>()(
  "EvolutionError",
  {
    reason: EvolutionErrorReason
  }
) {
  override get message() {
    return EvolutionErrorReason.match(this.reason, {
      OverlappingProposals: ({ path }) =>
        `Separate proposals affect the same file: ${path}. Combine them or use alternatives.`,
      StaleApproval: () => "The approved inputs have changed. Review the current files and propose the edit again.",
      DuplicateBefore: () => "Duplicate trait in before.",
      UnknownTrait: ({ path }) => `Unknown trait: ${path}.`,
      UnreadableTrait: ({ path, cause }) => `Could not read trait ${path}: ${CauseUtil.rootMessage(cause)}`,
      IrregularFile: ({ path }) => `Expected a regular workspace file: ${path}.`,
      ChangedBeforeRefinement: ({ path }) => `Trait changed before refinement: ${path}.`,
      AmbiguousReplacement: ({ name }) => `Specify a directory for ambiguous replacement: ${name}.`,
      MissingDirectory: ({ name }) => `Specify a directory for new trait ${name}.`,
      InvalidDirectory: ({ directory }) => `Invalid trait directory: ${directory}.`,
      MissingParent: ({ directory }) => `Missing parent for trait directory: ${directory}.`,
      IrregularDirectory: ({ directory }) => `Expected a regular trait directory: ${directory}.`,
      DuplicateReplacement: ({ path }) => `Duplicate replacement: ${path}.`,
      AlreadyExists: ({ path }) => `Trait already exists: ${path}.`,
      ChangedWhileEditing: ({ path }) => `Trait changed while editing: ${path}.`,
      Unreachable: ({ path }) =>
        `Replacement is ignored or excluded: ${path}. Save traits among the files Git lists or in a submodule.`
    })
  }
}
