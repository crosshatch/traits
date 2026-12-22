import { Effect, Record } from "effect"

import * as Evaluation from "../../../Evaluation/index.ts"
import * as Evolution from "../../../Evolution/index.ts"
import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as Progress from "../../Progress.ts"
import { IncompleteEvaluationError, IncompleteEvaluationErrorReason } from "./IncompleteEvaluationError.ts"

export const fixInconclusives = Effect.fn("Cli.Evaluate.fixInconclusives")(function* (report: Report.Report) {
  const groups = Report.inconclusive(report)
  if (groups === undefined) return undefined
  const count = Record.size(groups)
  yield* Display.diagnostic(Display.styleStderr("bold", "Trait refinement"))
  yield* Display.diagnostic(`Refining ${Format.pluralize(count, "trait")} with inconclusive findings…`, true)
  const revised = yield* Evolution.refine(groups).pipe(
    Progress.withAgentProgress,
    Effect.catchTags({
      TimeoutError: (cause) =>
        new IncompleteEvaluationError({
          reason: IncompleteEvaluationErrorReason.AgentTimeout({ cause, activity: "Refine" })
        })
    })
  )
  yield* Display.endSection
  if (revised === 0) {
    yield* Display.diagnostic("No traits revised.", true)
    return undefined
  }
  yield* Display.diagnostic(`Verifying refinements (${Format.pluralize(revised, "trait")} revised)…`, true)
  const evaluation = yield* Evaluation.evaluateFromFs.pipe(Progress.checks)
  const { resolved, violations, unverified } = Report.settled(groups, evaluation)
  yield* Display.diagnostic(
    `Inconclusive findings resolved: ${resolved} · Violations among them: ${violations} · Unverified: ${unverified}`,
    true
  )
  return evaluation
})
