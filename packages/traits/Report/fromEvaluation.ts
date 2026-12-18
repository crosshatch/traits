import { Array, Record } from "effect"

import { verdict } from "../Assessment/SegmentAssessment.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as TraitEvaluation from "../EvaluationResult/TraitEvaluation.ts"
import { TraitGuidance, type TraitName } from "../Trait/index.ts"
import type { FileFindings, IncompleteCheck } from "./FileFindings.ts"
import type { Inconclusive, InconclusiveSegment } from "./Inconclusive.ts"
import type { Report } from "./Report.ts"
import type { Violation } from "./Violation.ts"

/** Report uncertain scores separately from actionable findings. */
export const fromEvaluation = ({ traits, files: results }: Evaluation): Report | undefined => {
  const groups = new Map<TraitName, Inconclusive & { readonly segments: Array.NonEmptyArray<InconclusiveSegment> }>()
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
      const assessment = TraitEvaluation.assessment(outcome)
      if (assessment === undefined) {
        continue
      }
      const { threshold } = assessment
      for (const segment of assessment.segments) {
        const { location, applicability, adherence } = segment
        const result = verdict(threshold, segment)
        if (result === "applicability" || result === "adherence") {
          const entry: InconclusiveSegment = {
            path,
            reason: result,
            applicability,
            ...(location !== undefined && { location }),
            ...(adherence !== undefined && { adherence })
          }
          const group = groups.get(trait.name)
          if (group !== undefined) group.segments.push(entry)
          else
            groups.set(trait.name, {
              range: threshold,
              segments: [entry],
              ...(trait.assertion !== undefined && { assertion: trait.assertion }),
              ...(trait.subject !== undefined && { subject: trait.subject })
            })
          continue
        }
        if (result !== "violation" || adherence === undefined) continue
        violations.push({
          trait: trait.name,
          ...(location === undefined ? {} : { location }),
          adherence,
          threshold
        })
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
  if (groups.size > 0) return { files, guidance, inconclusive: Record.fromEntries(groups) }
  return files.length > 0 ? { files, guidance } : undefined
}
