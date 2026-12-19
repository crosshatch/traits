import { Effect, Result } from "effect"

import { Agent } from "../../../Agent/Agent.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as Comparison from "../../../Report/Comparison.ts"
import * as Report from "../../../Report/index.ts"
import * as Review from "../../../Review/index.ts"
import { formatCount } from "../../../util/formatCount.ts"
import * as Display from "../../Display.ts"
import * as Progress from "../../Progress.ts"
import { IncompleteEvaluation } from "./IncompleteEvaluation.ts"
import { printReport } from "./printReport.ts"

export const run = Effect.fn("Cli.evaluate.after")(function* (
  mode: "confirm" | "fix",
  before: Evaluation.Evaluation,
  report: Report.Report,
  {
    verbose = false,
    fixInconclusives = false
  }: { readonly verbose?: boolean; readonly fixInconclusives?: boolean } = {}
) {
  const { violations, files } = Report.counts(report)
  if (violations === 0) return { evaluation: before, report, deferredDisputes: undefined, definitions: undefined }
  const numbered = Report.withFindingIds(report)
  const agent = yield* Agent
  const prompt = yield* Review.toPrompt(numbered, mode)
  const violationCount = formatCount(violations, "violation")
  if (mode === "fix") yield* Display.diagnostic(Display.styleStderr("bold", "Source fixes"))
  yield* Display.diagnostic(
    mode === "confirm"
      ? `Checking ${violationCount} for false positives…`
      : `Running fix agent for ${violationCount} across ${formatCount(files, "file")}…`,
    true
  )
  const reply = yield* agent.run({
    permission: mode === "fix" ? "edit" : "read",
    prompt,
    verbose
  })
  yield* Display.endSection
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
  if (mode === "fix") yield* Display.diagnostic("Verifying fixes…", true)
  const { evaluation, accepted } =
    mode === "fix"
      ? yield* Evaluation.verifyFixes(before, disputes).pipe(
          Evaluation.fromFs,
          Progress.checks,
          Effect.tapError(() =>
            Result.isFailure(extraction) ? Display.diagnostic(extraction.failure.message) : Effect.void
          )
        )
      : yield* Evaluation.applyDisputes(before, disputes)
  const after = Report.fromEvaluation(evaluation)
  const comparison = Comparison.make(report, after, accepted)
  const defer = fixInconclusives && !verbose && after?.inconclusive !== undefined
  const definitions =
    !defer && Result.isSuccess(extraction) && (mode === "fix" || comparison.disputed > 0)
      ? yield* printReport(after, verbose, accepted)
      : undefined
  const showSuccess = after === undefined && mode === "fix" && Result.isSuccess(extraction)
  yield* Display.diagnostic(Comparison.render(comparison, mode), !showSuccess)
  if (Result.isFailure(extraction)) return yield* extraction.failure
  if (showSuccess) {
    const display = yield* Display.stdout
    yield* Display.log(Display.style(display, "green", "No violations remain."), true)
  }
  return { evaluation, report: after, definitions, deferredDisputes: defer ? accepted : undefined }
})
