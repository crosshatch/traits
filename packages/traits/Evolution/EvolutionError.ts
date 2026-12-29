import { Schema as S } from "effect"

import { WorkspacePath } from "../schema/index.ts"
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
  InvalidDirectory: { directory: WorkspacePath },
  MissingParent: { directory: WorkspacePath },
  IrregularDirectory: { directory: WorkspacePath },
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
      OverlappingProposals: (overlappingProposals) =>
        `Separate proposals affect the same file: ${overlappingProposals.path}. Combine them or use alternatives.`,
      StaleApproval: () => "The approved inputs have changed. Review the current files and propose the edit again.",
      DuplicateBefore: () => "Duplicate trait in before.",
      UnknownTrait: (unknownTrait) => `Unknown trait: ${unknownTrait.path}.`,
      UnreadableTrait: (unreadableTrait) =>
        `Could not read trait ${unreadableTrait.path}: ${CauseUtil.rootMessage(unreadableTrait.cause)}`,
      IrregularFile: (irregularFile) => `Expected a regular workspace file: ${irregularFile.path}.`,
      ChangedBeforeRefinement: (changedBeforeRefinement) =>
        `Trait changed before refinement: ${changedBeforeRefinement.path}.`,
      AmbiguousReplacement: (ambiguousReplacement) =>
        `Specify a directory for ambiguous replacement: ${ambiguousReplacement.name}.`,
      MissingDirectory: (missingDirectory) => `Specify a directory for new trait ${missingDirectory.name}.`,
      InvalidDirectory: (invalidDirectory) => `Invalid trait directory: ${invalidDirectory.directory}.`,
      MissingParent: (missingParent) => `Missing parent for trait directory: ${missingParent.directory}.`,
      IrregularDirectory: (irregularDirectory) =>
        `Expected a regular trait directory: ${irregularDirectory.directory}.`,
      DuplicateReplacement: (duplicateReplacement) => `Duplicate replacement: ${duplicateReplacement.path}.`,
      AlreadyExists: (alreadyExists) => `Trait already exists: ${alreadyExists.path}.`,
      ChangedWhileEditing: (changedWhileEditing) => `Trait changed while editing: ${changedWhileEditing.path}.`,
      Unreachable: (unreachable) =>
        `Replacement is ignored or excluded: ${unreachable.path}. Save traits among the files Git lists or in a submodule.`
    })
  }
}
