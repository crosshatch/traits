import { Record, Schema as S } from "effect"

import { Assessment } from "../Evaluation/Assessment.ts"
import type { Evaluation } from "../Evaluation/Evaluation.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { type ResolvedTrait, TraitName } from "../Trait/index.ts"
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
  /** The digest of each trait, keyed by trait name. */
  traits: S.Record(TraitName, Digest),
  /** Keyed by workspace-relative input path. */
  files: S.Record(WorkspacePath, FileState)
}).check(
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

export const empty: TraitsState = { traits: {}, files: {} }

/** An assessment is current only while the file and the trait both still match their recorded digests. */
export const lookup =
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

/** A changed trait drops its assessments in every file. A changed file drops all of its assessments. */
export const merge = (state: TraitsState, evaluation: Evaluation): TraitsState => {
  const traits = new Map(Record.toEntries(state.traits))
  const dynamic = new Set<string>()
  const changed = new Set<string>()
  for (const { trait, digest } of evaluation.traits) {
    if (trait.prelude !== undefined) dynamic.add(trait.name)
    const recorded = traits.get(trait.name)
    if (recorded !== undefined && recorded !== digest) {
      changed.add(trait.name)
    }
    traits.set(trait.name, digest)
  }

  const files = new Map<string, FileState>()
  for (const [path, file] of Record.toEntries(state.files)) {
    const current = Record.filter(file.traits, (_, name) => !changed.has(name) && !dynamic.has(name))
    if (!Record.isEmptyRecord(current)) {
      files.set(path, { digest: file.digest, traits: current })
    }
  }
  for (const [path, file] of Record.toEntries(evaluation.files)) {
    const previous = files.get(path)
    const next = new Map(previous?.digest === file.digest ? Record.toEntries(previous.traits) : [])
    for (const [name, outcome] of Record.toEntries(file.traits)) {
      if (outcome._tag === "Assessed" && !dynamic.has(name)) {
        next.set(name, outcome.assessment)
      }
    }
    if (next.size === 0) {
      files.delete(path)
    } else {
      files.set(path, { digest: file.digest, traits: Record.fromEntries(next) })
    }
  }
  return { traits: Record.fromEntries(traits), files: Record.fromEntries(files) }
}
