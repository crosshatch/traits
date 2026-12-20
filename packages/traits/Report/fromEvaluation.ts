import { Effect, Match, Record } from "effect"

import { verdict } from "../Assessment/SegmentAssessment.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as TraitEvaluation from "../EvaluationResult/TraitEvaluation.ts"
import { TraitGuidance, type TraitName } from "../Trait/index.ts"
import type { Finding } from "./Finding.ts"
import { FindingIdGenerator, layer as findingIds } from "./FindingIdGenerator.ts"
import type { Report } from "./Report.ts"
import type { Verdict } from "./Verdict.ts"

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
    for (const { trait } of traits) {
      const outcome = Record.has(file.traits, trait.name) ? file.traits[trait.name] : undefined
      if (outcome === undefined || outcome._tag === "Excluded") {
        continue
      }
      if (outcome._tag === "Incomplete") {
        incomplete.push({ path, trait: trait.name, reason: outcome.reason })
      }
      const assessment = TraitEvaluation.assessment(outcome)
      if (assessment === undefined) {
        continue
      }
      for (const segment of assessment.segments) {
        const { location, applicability, adherence } = segment
        const result = Match.value(verdict(threshold, segment)).pipe(
          Match.withReturnType<Verdict>(),
          Match.whenOr("applicability", "adherence", (reason) => ({ _tag: "Inconclusive", reason })),
          Match.when("dismissed", () => ({ _tag: "Dismissed", reason: segment.dismissed! })),
          Match.when("compliant", () => ({ _tag: "Compliant" })),
          Match.when("not-applicable", () => ({ _tag: "NotApplicable" })),
          Match.when("violation", () => ({
            _tag: "Violation",
            id: nextId(),
            dismissible: TraitEvaluation.isDismissible(outcome, trait)
          })),
          Match.exhaustive
        )
        findings.push({
          path,
          trait: trait.name,
          threshold,
          applicability,
          ...(location !== undefined && { location }),
          ...(adherence !== undefined && { adherence }),
          verdict: result
        })
        if ((result._tag === "Violation" || result._tag === "Inconclusive") && !Record.has(guidance, trait.name)) {
          guidance[trait.name] = {
            ...TraitGuidance.make(trait),
            ...(trait.subject !== undefined && { subject: trait.subject })
          }
        }
      }
    }
  }
  return findings.length === 0 && incomplete.length === 0 ? undefined : { findings, incomplete, guidance }
})

/** Start numbering at one for a report outside a persistent session. */
export const standalone = (evaluation: Evaluation) => fromEvaluation(evaluation).pipe(Effect.provide(findingIds))
