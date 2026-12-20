import { Array, Effect, Equal, Result } from "effect"

import { Agent } from "../../../Agent/Agent.ts"
import type { PinnedDispute } from "../../../Assessment/Dispute.ts"
import { AssessmentStore } from "../../../AssessmentStore.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as Comparison from "../../../Report/Comparison.ts"
import * as Report from "../../../Report/index.ts"
import * as Review from "../../../Review/index.ts"
import { sameDecisionModel, type DecisionModel } from "../../../TraitsConfig/index.ts"
import * as Format from "../../../util/Format.ts"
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
  const { report: numbered, byId } = Report.withFindingIds(report, before)
  const count = mode === "confirm" ? byId.size : violations
  if (count === 0) return { evaluation: before, report, deferredDisputes: undefined, definitions: undefined }
  const agent = yield* Agent
  const prompt = yield* Review.toPrompt(numbered, mode)
  const violationCount = Format.pluralize(count, "violation")
  if (mode === "fix") yield* Display.diagnostic(Display.styleStderr("bold", "Source fixes"))
  yield* Display.diagnostic(
    mode === "confirm"
      ? `Checking ${violationCount} for false positives…`
      : `Running fix agent for ${violationCount} across ${Format.pluralize(files, "file")}…`,
    true
  )
  const reply = yield* agent.run({
    permission: mode === "fix" ? "edit" : "read",
    prompt,
    verbose
  })
  yield* Display.endSection
  const extraction = yield* Review.disputesFromReply(byId, reply).pipe(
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
  const current =
    mode === "fix"
      ? yield* Evaluation.evaluateFromFs().pipe(
          Progress.checks,
          Effect.tapError(() =>
            Result.isFailure(extraction) ? Display.diagnostic(extraction.failure.message) : Effect.void
          )
        )
      : before
  const accepted = yield* acceptDisputes(before.model, disputes, current)
  const evaluation = Evaluation.withDisputes(current, accepted)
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

export const acceptDisputes = Effect.fn("Cli.evaluate.acceptDisputes")(function* (
  model: DecisionModel,
  disputes: ReadonlyArray<PinnedDispute>,
  current: Evaluation.Evaluation
) {
  if (disputes.length === 0 || !sameDecisionModel(model, current.model)) return []
  const eligible = Evaluation.disputable(current)
  const candidates = Array.filter(disputes, ({ file, trait, dispute }) => {
    const target = eligible(file.path, dispute.trait)
    return target !== undefined && target.file.digest === file.digest && Equal.equals(target.trait, trait)
  })
  if (candidates.length === 0) return []
  const store = yield* AssessmentStore
  const saved = yield* store.dispute(model, current.threshold, candidates)
  return Array.map(saved, ({ dispute }) => dispute)
})
