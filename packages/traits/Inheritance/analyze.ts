import { Effect, pipe, Schema as S } from "effect"

import * as Check from "../Check/index.ts"
import * as Report from "../Report/index.ts"
import { GlobPatterns } from "../schema/index.ts"
import * as Tension from "../Tension/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import type { Candidate } from "./Candidate.ts"
import type { CandidateAnalysis, CandidatePreview } from "./CandidateAnalysis.ts"

/** Runs an effect as if the candidate were enabled, without recording that it is. */
export const enabling = (candidate: Candidate) =>
  Effect.updateService(CurrentTraitsConfig, (config) => ({
    ...config,
    inheritance: {
      ...config.inheritance,
      enabled: { ...config.inheritance.enabled, [candidate.path]: candidate.digest }
    }
  }))

/** Narrows the checks an effect runs to the candidate's trait alone. */
export const selecting = (candidate: Candidate) =>
  Effect.provideServiceEffect(
    Check.CheckSelection,
    pipe(
      candidate.path,
      S.decodeEffect(GlobPatterns.GlobPattern),
      Effect.map((pattern) => ({ traits: [pattern] }))
    )
  )

/** The tensions between a candidate and the traits already checked against: those it duplicates, contradicts or overlaps. */
export const detectTensions = Effect.fn("Inheritance.detectTensions")(function* (candidate: Candidate) {
  const active = yield* Trait.traits
  const resolved = yield* Trait.pin({ path: candidate.path, content: candidate.trait })
  return yield* Tension.detect({
    traits: [...active, resolved],
    focus: new Set([candidate.path])
  }).pipe(Effect.map((detected) => detected.tensions))
})

/**
 * Checks against the candidate as if it were enabled, without recording that it is. The assessments are saved, so the
 * check that follows a ruling that enables it asks the model nothing more.
 */
export const check = (candidate: Candidate) => Check.check.pipe(selecting(candidate), enabling(candidate))

/** What checking against the candidate finds: the files it flags, and how many checks could not be finished. */
export const preview = Effect.fn("Inheritance.preview")(function* (candidate: Candidate) {
  const result = yield* check(candidate)
  const report = yield* Report.make(result).pipe(Effect.provide(Report.FindingIdGenerator.layer))
  return {
    flagged: Report.suspicionsByFile(report),
    incomplete: Report.counts(report).incomplete
  } satisfies CandidatePreview
})

/**
 * How a candidate fits the project: its tensions with the traits already checked against, and the files it would flag.
 * It is not checked against when it duplicates a trait, since it is then likely to be disabled, or when it has a
 * prelude, since that would have an agent act on a definition nobody has approved.
 */
export const analyze = Effect.fn("Inheritance.analyze")(function* (candidate: Candidate) {
  const tensions = yield* detectTensions(candidate)
  const unchecked = candidate.trait.prelude !== undefined || pipe(tensions, Tension.hasRelation("duplicate"))
  return {
    candidate,
    tensions,
    ...(!unchecked && { preview: yield* preview(candidate) })
  } satisfies CandidateAnalysis
})
