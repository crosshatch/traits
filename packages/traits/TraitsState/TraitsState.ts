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

/** Rebuild the cache from the full evaluation, including cache hits. Only referenced digests survive. */
export const fromEvaluation = (evaluation: Evaluation, current: TraitsState): TraitsState => {
  const reusable = new Map<string, ResolvedTrait>()
  for (const resolved of evaluation.traits) {
    if (resolved.trait.prelude === undefined) reusable.set(resolved.trait.name, resolved)
  }

  const cached = lookup(current)
  const traits = new Map<TraitName, Digest>()
  const files = new Map<string, FileState>()
  for (const [path, file] of Record.toEntries(evaluation.files)) {
    const assessments = new Map<TraitName, Assessment>()
    for (const [name, outcome] of Record.toEntries(file.traits)) {
      const resolved = reusable.get(name)
      if (resolved === undefined || outcome._tag === "Excluded") continue
      // Another run may have finished this pair since our initial cache read.
      const assessment = outcome._tag === "Assessed" ? outcome.assessment : cached(path, file.digest, resolved)
      if (assessment === undefined) continue
      assessments.set(resolved.trait.name, assessment)
      traits.set(resolved.trait.name, resolved.digest)
    }
    if (assessments.size > 0) {
      files.set(path, { digest: file.digest, traits: Record.fromEntries(assessments) })
    }
  }
  return { traits: Record.fromEntries(traits), files: Record.fromEntries(files) }
}
