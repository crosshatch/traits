import { Effect, Record } from "effect"

import * as Check from "../../../Check/index.ts"
import * as Evolution from "../../../Evolution/index.ts"
import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as Progress from "../../Progress.ts"
import { IncompleteCheckError, IncompleteCheckErrorReason } from "./IncompleteCheckError.ts"

export const fixUncertain = Effect.fn("Cli.Check.fixUncertain")(function* (report: Report.Report) {
  const groups = Report.Uncertain.fromReport(report)
  if (groups === undefined) {
    return undefined
  }
  const count = Record.size(groups)
  yield* Display.diagnostic(Display.styleStderr("bold", "Trait refinement"))
  yield* Display.diagnostic(`Refining ${Format.pluralize(count, "trait")} with uncertain findings…`, true)
  const revised = yield* Evolution.refine(groups).pipe(
    Progress.withAgentProgress,
    Effect.catchTags({
      TimeoutError: (cause) =>
        IncompleteCheckError.make({
          reason: IncompleteCheckErrorReason.cases.AgentTimeout.make({ cause, activity: "Refine" })
        })
    })
  )
  yield* Display.endSection
  if (revised === 0) {
    yield* Display.diagnostic("No traits revised.", true)
    return undefined
  }
  yield* Display.diagnostic(`Verifying refinements (${Format.pluralize(revised, "trait")} revised)…`, true)
  const checkResult = yield* Check.check.pipe(Progress.checks)
  const { resolved, suspicions, unverified } = Report.Uncertain.settled(groups, checkResult)
  yield* Display.diagnostic(
    `Uncertain findings resolved: ${resolved} · Suspicions among them: ${suspicions} · Unverified: ${unverified}`,
    true
  )
  return checkResult
})
