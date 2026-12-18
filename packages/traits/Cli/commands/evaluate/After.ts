import { Console, Effect, Result } from "effect"

import { Agent } from "../../../Agent/Agent.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as Comparison from "../../../Report/Comparison.ts"
import * as Finding from "../../../Report/Finding.ts"
import * as Report from "../../../Report/index.ts"
import * as Review from "../../../Review/index.ts"
import { formatCount } from "../../../util/formatCount.ts"
import { IncompleteEvaluation } from "./IncompleteEvaluation.ts"
import { printReport } from "./printReport.ts"

export const run = Effect.fn("Cli.evaluate.after")(function* (
  mode: "confirm" | "fix",
  before: Evaluation.Evaluation,
  report: Report.Report,
  compact?: boolean
) {
  const { violations, files } = Report.counts(report)
  if (violations === 0) return report
  const numbered = Report.withFindingIds(report)
  const agent = yield* Agent
  const prompt = yield* Review.toPrompt(numbered, mode)
  const violationCount = formatCount(violations, "violation")
  yield* Console.error(
    mode === "confirm"
      ? `Checking ${violationCount} for false positives…`
      : `Running fix agent for ${violationCount} across ${formatCount(files, "file")}…`
  )
  const reply = yield* agent.run({
    permission: mode === "fix" ? "edit" : "read",
    prompt
  })
  const extraction = yield* Review.extractDisputes(numbered, reply).pipe(
    Effect.catchTag("AiError", (cause) => new IncompleteEvaluation({ cause })),
    Effect.result
  )
  // A failed extraction cannot clear a finding. Still verify edits the agent already made.
  if (
    Result.isFailure(extraction) &&
    (mode === "confirm" ||
      extraction.failure._tag === "DecisionModelError" ||
      extraction.failure._tag === "SchemaError")
  ) {
    return yield* extraction.failure
  }
  const disputes = Result.isSuccess(extraction) ? extraction.success : []
  if (mode === "fix") yield* Console.log("Verifying fixes…")
  const { evaluation, accepted } =
    mode === "fix"
      ? yield* Evaluation.verifyFixes(before, disputes).pipe(
          Evaluation.fromFs,
          Effect.tapError(() =>
            Result.isFailure(extraction) ? Console.error(extraction.failure.message) : Effect.void
          )
        )
      : yield* Evaluation.applyDisputes(before, disputes)
  const after = Report.fromEvaluation(evaluation)
  const comparison = Comparison.make(report, after, accepted)
  for (const dispute of accepted) yield* Finding.render(dispute).pipe(Effect.flatMap(Console.log))
  yield* Console.error(Comparison.render(comparison, mode))
  if (Result.isFailure(extraction)) return yield* extraction.failure
  if (after === undefined) {
    if (mode === "fix") yield* Console.log("No violations remain.")
  } else if (mode === "fix" || comparison.disputed > 0) {
    yield* printReport(after, compact ?? false)
  }
  return after
})
