import { Array, Record } from "effect"

import * as Evaluation from "../Evaluation/index.ts"
import { TraitGuidance, type TraitName } from "../Trait/index.ts"
import type { FileFindings, IncompleteCheck, Report, Violation } from "./Report.ts"

/** Keep only what needs attention: violations, with their traits' guidance, and checks that could not finish. */
export const fromEvaluation = ({ traits, files: results }: Evaluation.Evaluation): Report | undefined => {
  const files: Array<FileFindings> = []
  const guidance: Record<TraitName, TraitGuidance> = {}
  for (const [path, file] of Record.toEntries(results)) {
    const violations: Array<Violation> = []
    const incomplete: Array<IncompleteCheck> = []
    for (const { trait } of traits) {
      const outcome = Record.has(file.traits, trait.name) ? file.traits[trait.name] : undefined
      if (outcome === undefined || outcome._tag === "Excluded") {
        continue
      }
      if (outcome._tag === "Incomplete") {
        incomplete.push({ trait: trait.name, reason: outcome.reason })
      }
      const assessment = outcome._tag === "Assessed" ? outcome.assessment : outcome.partial
      if (assessment === undefined) {
        continue
      }
      const { threshold } = assessment
      for (const { location, adherence } of Array.filter(assessment.segments, Evaluation.violates(threshold))) {
        violations.push({ trait: trait.name, ...(location === undefined ? {} : { location }), adherence, threshold })
        if (!Record.has(guidance, trait.name)) {
          guidance[trait.name] = TraitGuidance.make(trait)
        }
      }
    }
    if (Array.isArrayNonEmpty(violations) || Array.isArrayNonEmpty(incomplete)) {
      files.push({
        path,
        ...(Array.isArrayNonEmpty(violations) ? { violations } : {}),
        ...(Array.isArrayNonEmpty(incomplete) ? { incomplete } : {})
      })
    }
  }
  return Array.isArrayNonEmpty(files) ? { files, guidance } : undefined
}
