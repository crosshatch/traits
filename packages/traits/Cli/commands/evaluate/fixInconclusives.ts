import { Array, Effect, Record } from "effect"

import * as SegmentAssessment from "../../../Assessment/SegmentAssessment.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as TraitEvaluation from "../../../EvaluationResult/TraitEvaluation.ts"
import * as Evolution from "../../../Evolution/index.ts"
import * as Report from "../../../Report/index.ts"
import * as PositionRange from "../../../schema/PositionRange.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as Progress from "../../Progress.ts"
import { IncompleteEvaluation, IncompleteEvaluationReason } from "./IncompleteEvaluation.ts"

export const fixInconclusives = Effect.fn("Cli.Evaluate.fixInconclusives")(function* (report: Report.Report) {
  const groups = Report.inconclusive(report)
  if (groups === undefined) return undefined
  const count = Record.size(groups)
  yield* Display.diagnostic(Display.styleStderr("bold", "Trait refinement"))
  yield* Display.diagnostic(`Refining ${Format.pluralize(count, "trait")} with inconclusive findings…`, true)
  const revised = yield* Evolution.refine(groups).pipe(
    Progress.withAgentProgress,
    Effect.catchTag(
      "TimeoutError",
      (cause) =>
        new IncompleteEvaluation({ reason: IncompleteEvaluationReason.AgentTimeout({ cause, activity: "Refine" }) })
    )
  )
  yield* Display.endSection
  if (revised === 0) {
    yield* Display.diagnostic("No traits revised.", true)
    return undefined
  }
  yield* Display.diagnostic(`Verifying refinements (${Format.pluralize(revised, "trait")} revised)…`, true)
  const evaluation = yield* Evaluation.evaluateFromFs().pipe(Progress.checks)
  let resolved = 0
  let violations = 0
  let unverified = 0
  for (const [traitPath, group] of Record.toEntries(groups)) {
    for (const { path, location } of group.segments) {
      const assessment = TraitEvaluation.assessment(evaluation.files[path]?.traits[traitPath])
      const segment = Array.findFirst(assessment?.segments ?? [], (item) =>
        PositionRange.equivalence(location, item.location)
      )
      if (segment._tag === "None") {
        unverified++
        continue
      }
      const outcome = SegmentAssessment.verdict(evaluation.threshold, segment.value)
      if (outcome._tag === "Inconclusive") continue
      resolved++
      if (outcome._tag === "Violation") violations++
    }
  }
  yield* Display.diagnostic(
    `Inconclusive findings resolved: ${resolved} · Violations among them: ${violations} · Unverified: ${unverified}`,
    true
  )
  return evaluation
})
