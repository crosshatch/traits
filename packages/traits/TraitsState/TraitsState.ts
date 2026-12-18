import { Record, Schema as S } from "effect"

import { Assessment } from "../Assessment/Assessment.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { type ResolvedTrait, TraitName } from "../Trait/index.ts"
import { type DecisionModel, DecisionModelFromString, sameDecisionModel } from "../TraitsConfig/ModelConfig.ts"
import { Digest } from "../util/Digest.ts"

export type FileState = typeof FileState.Type
export const FileState = S.Struct({
  /** Digest of the entire input file. */
  digest: Digest,
  /** Finished assessments keyed by trait name. Exclusions are recomputed and incomplete work is retried. */
  traits: S.Record(TraitName, Assessment).check(S.isMinProperties(1))
})

/** Finished assessments, and the version of each trait they were made against. */
export type TraitsState = typeof TraitsState.Type
export const TraitsState = S.Struct({
  /** Decision model that produced this snapshot. */
  model: DecisionModelFromString,
  /** The digest of each trait, keyed by trait name. */
  traits: S.Record(TraitName, Digest),
  /** Keyed by workspace-relative input path. */
  files: S.Record(WorkspacePath, FileState)
})
  .annotate({ description: "Finished assessments, and the version of each trait they were made against." })
  .check(
    S.makeFilter(({ traits, files }) => {
      for (const [path, file] of Record.toEntries(files)) {
        for (const name of Record.keys(file.traits)) {
          if (!Record.has(traits, name)) {
            return `Missing digest for the trait ${name} referenced by ${path}.`
          }
        }
      }
      return true
    })
  )

export const empty = (model: DecisionModel): TraitsState => ({ model, traits: {}, files: {} })

/** A changed model invalidates the entire snapshot before any pair is checked. */
export const lookup = (state: TraitsState | undefined, model: DecisionModel) =>
  state !== undefined && sameDecisionModel(state.model, model) ? lookupAssessment(state) : () => undefined

const lookupAssessment =
  (state: TraitsState) =>
  (path: WorkspacePath, digest: Digest, { trait, digest: version }: ResolvedTrait): Assessment | undefined => {
    // Prelude evidence can change independently of both digests.
    if (trait.prelude !== undefined) return undefined
    const file = Record.has(state.files, path) ? state.files[path] : undefined
    const recorded = Record.has(state.traits, trait.name) ? state.traits[trait.name] : undefined
    if (file?.digest !== digest || recorded !== version) {
      return undefined
    }
    return Record.has(file.traits, trait.name) ? file.traits[trait.name] : undefined
  }
