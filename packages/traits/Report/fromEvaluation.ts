import { Effect, Record } from "effect"

import { verdict } from "../Assessment/SegmentAssessment.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as TraitEvaluation from "../EvaluationResult/TraitEvaluation.ts"
import { TraitGuidance, type TraitName } from "../Trait/index.ts"
import type { Finding } from "./Finding.ts"
import { FindingIdGenerator, layer as findingIds } from "./FindingIdGenerator.ts"
import type { Report } from "./Report.ts"
import { Verdict } from "./Verdict.ts"

/** Collect every assessed segment, including passes and saved dismissals. */
export const fromEvaluation = Effect.fnUntraced(function* ({
  threshold,
  traits,
  files: results
}: Evaluation): Effect.fn.Return<Report | undefined, never, FindingIdGenerator> {
  const nextId = yield* FindingIdGenerator
  const findings: Array<Finding> = []
  const incomplete: Array<Report["incomplete"][number]> = []
  const guidance: Record<TraitName, Report["guidance"][TraitName]> = {}
  for (const [path, file] of Record.toEntries(results)) {
    if (file.digest === undefined) continue
    for (const { file: source, content } of traits) {
      const { name } = content
      const outcome = Record.has(file.traits, source.path) ? file.traits[source.path] : undefined
      if (outcome === undefined || outcome._tag === "Excluded") {
        continue
      }
      if (outcome._tag === "Incomplete") {
        incomplete.push({ path, trait: name, reason: outcome.reason })
      }
      const assessment = TraitEvaluation.assessment(outcome)
      if (assessment === undefined) {
        continue
      }
      for (const segment of assessment.segments) {
        const { location, scores } = segment
        const result = verdict(threshold, segment)
        findings.push({
          path,
          trait: name,
          threshold,
          scores,
          ...(location !== undefined && { location }),
          verdict:
            result._tag === "Violation"
              ? Verdict.cases.Violation.make({
                  id: nextId(),
                  dismissible: TraitEvaluation.isDismissible(outcome, content)
                })
              : result
        })
        if ((result._tag === "Violation" || result._tag === "Inconclusive") && !Record.has(guidance, name)) {
          guidance[name] = TraitGuidance.make(content)
        }
      }
    }
  }
  return findings.length === 0 && incomplete.length === 0 ? undefined : { findings, incomplete, guidance }
})

/** Start numbering at one for a report outside a persistent session. */
export const standalone = (evaluation: Evaluation) => fromEvaluation(evaluation).pipe(Effect.provide(findingIds))
